// The iOS Keychain, for what the app reads while the phone is locked.
//
// An item written without saying when it may be read (what the keyring
// crate does) is readable only while the phone is unlocked: iOS's default,
// kSecAttrAccessibleWhenUnlocked. But the app is also started in the
// background, the phone locked in a pocket, to check for new grades
// (ios_notifications.rs). The kept login couldn't be read then
// (errSecInteractionNotAllowed), which the app took for no login kept, for
// as long as it ran: the student who opened it later found the login form.
// Nor could the session secret (secret.rs): the app ran on a new one, which
// doesn't open the session's cookie.
//
// Here an item is written readable once the phone has been unlocked since
// it started (kSecAttrAccessibleAfterFirstUnlock): what Apple says to use
// for what an app needs in the background. An item written before is
// changed to that the first time it is read, the phone unlocked. Like the
// default, it goes to a new phone with an encrypted backup; nothing else
// about the item changes: it is the same one the keyring crate wrote and
// reads (a generic password, by service and account).
//
// Built for the Mac's tests too, without the attribute (the Mac's keychain
// files have none): tests::an_item_is_written_read_and_deleted, run by hand.
#![cfg_attr(any(debug_assertions, not(target_os = "ios")), allow(dead_code))]

use core_foundation::base::{CFType, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::data::CFData;
use core_foundation::dictionary::CFDictionary;
use core_foundation::string::{CFString, CFStringRef};
use core_foundation_sys::base::{CFTypeRef, OSStatus};
use security_framework_sys::base::{errSecItemNotFound, errSecSuccess};
use security_framework_sys::item::{kSecAttrAccount, kSecAttrService, kSecClass, kSecClassGenericPassword, kSecMatchLimit, kSecReturnData, kSecValueData};
use security_framework_sys::keychain_item::{SecItemAdd, SecItemCopyMatching, SecItemDelete, SecItemUpdate};

#[link(name = "Security", kind = "framework")]
extern "C" {
    static kSecMatchLimitOne: CFStringRef;
    #[cfg(target_os = "ios")]
    static kSecAttrAccessible: CFStringRef;
    #[cfg(target_os = "ios")]
    static kSecAttrAccessibleAfterFirstUnlock: CFStringRef;
}

// The phone is locked and the item isn't one to read then.
const INTERACTION_NOT_ALLOWED: OSStatus = -25308;
// What was found isn't data (errSecParam): never seen, for a password.
const NOT_DATA: OSStatus = -50;

// What the Keychain answered, when it isn't done.
#[derive(Debug, PartialEq)]
pub struct Refusal(pub OSStatus);

impl std::fmt::Display for Refusal {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.0 {
            INTERACTION_NOT_ALLOWED => write!(formatter, "the phone is locked ({})", self.0),
            code => write!(formatter, "the Keychain answered {code}"),
        }
    }
}

fn key(name: CFStringRef) -> CFString {
    // A constant of the system's: not ours to release.
    unsafe { CFString::wrap_under_get_rule(name) }
}

// The item: a generic password, by service and account.
fn item(service: &str, account: &str) -> Vec<(CFString, CFType)> {
    unsafe {
        vec![
            (key(kSecClass), key(kSecClassGenericPassword).as_CFType()),
            (key(kSecAttrService), CFString::new(service).as_CFType()),
            (key(kSecAttrAccount), CFString::new(account).as_CFType()),
        ]
    }
}

// When the item may be read: once the phone has been unlocked since it
// started.
#[cfg(target_os = "ios")]
fn readable_in_the_background() -> Vec<(CFString, CFType)> {
    unsafe { vec![(key(kSecAttrAccessible), key(kSecAttrAccessibleAfterFirstUnlock).as_CFType())] }
}

#[cfg(not(target_os = "ios"))]
fn readable_in_the_background() -> Vec<(CFString, CFType)> {
    Vec::new()
}

fn done(status: OSStatus) -> Result<(), Refusal> {
    if status == errSecSuccess {
        Ok(())
    } else {
        Err(Refusal(status))
    }
}

// Ok(None): the Keychain works and holds no such item.
pub fn read(service: &str, account: &str) -> Result<Option<Vec<u8>>, Refusal> {
    let mut query = item(service, account);
    unsafe {
        query.push((key(kSecReturnData), CFBoolean::true_value().as_CFType()));
        query.push((key(kSecMatchLimit), key(kSecMatchLimitOne).as_CFType()));
    }
    let query = CFDictionary::from_CFType_pairs(&query);
    let mut found: CFTypeRef = std::ptr::null();
    let status = unsafe { SecItemCopyMatching(query.as_concrete_TypeRef(), &mut found) };
    if status == errSecItemNotFound {
        return Ok(None);
    }
    done(status)?;
    if found.is_null() {
        return Ok(None);
    }
    // Ours to release (the Copy rule).
    let value = unsafe { CFType::wrap_under_create_rule(found) };
    let Some(data) = value.downcast::<CFData>() else { return Err(Refusal(NOT_DATA)) };
    // An item written before: readable in the background from now on. Read
    // just now, so the phone is unlocked and the change is allowed.
    let attributes = readable_in_the_background();
    if !attributes.is_empty() {
        let _ = update(service, account, attributes);
    }
    Ok(Some(data.bytes().to_vec()))
}

fn update(service: &str, account: &str, attributes: Vec<(CFString, CFType)>) -> Result<(), Refusal> {
    let query = CFDictionary::from_CFType_pairs(&item(service, account));
    let attributes = CFDictionary::from_CFType_pairs(&attributes);
    done(unsafe { SecItemUpdate(query.as_concrete_TypeRef(), attributes.as_concrete_TypeRef()) })
}

// Written, or written over.
pub fn write(service: &str, account: &str, secret: &[u8]) -> Result<(), Refusal> {
    let mut attributes = vec![(key(unsafe { kSecValueData }), CFData::from_buffer(secret).as_CFType())];
    attributes.extend(readable_in_the_background());
    match update(service, account, attributes.clone()) {
        Err(Refusal(status)) if status == errSecItemNotFound => {
            let mut new = item(service, account);
            new.extend(attributes);
            let new = CFDictionary::from_CFType_pairs(&new);
            done(unsafe { SecItemAdd(new.as_concrete_TypeRef(), std::ptr::null_mut()) })
        }
        written => written,
    }
}

// Deleted; one that wasn't there is deleted too.
pub fn delete(service: &str, account: &str) -> Result<(), Refusal> {
    let query = CFDictionary::from_CFType_pairs(&item(service, account));
    match unsafe { SecItemDelete(query.as_concrete_TypeRef()) } {
        status if status == errSecItemNotFound => Ok(()),
        status => done(status),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Against the Mac's own keychain: `cargo test -- --ignored keychain`.
    // An item of its own, taken away at the end.
    #[test]
    #[ignore = "writes to this Mac's keychain"]
    fn an_item_is_written_read_and_deleted() {
        let (service, account) = ("fr.tafac.desktop.tests", format!("keychain-{}", std::process::id()));
        assert_eq!(read(service, &account), Ok(None));
        assert_eq!(write(service, &account, b"first"), Ok(()));
        assert_eq!(read(service, &account), Ok(Some(b"first".to_vec())));
        // Written over, not beside.
        assert_eq!(write(service, &account, b"second, longer"), Ok(()));
        assert_eq!(read(service, &account), Ok(Some(b"second, longer".to_vec())));
        assert_eq!(delete(service, &account), Ok(()));
        assert_eq!(read(service, &account), Ok(None));
        assert_eq!(delete(service, &account), Ok(()));
    }

    #[test]
    fn a_locked_phone_is_said_as_such() {
        assert!(Refusal(INTERACTION_NOT_ALLOWED).to_string().contains("locked"));
        assert_eq!(Refusal(-50).to_string(), "the Keychain answered -50");
    }
}
