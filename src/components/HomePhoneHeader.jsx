import { Icon } from '@iconify/react'
import HomeIcon from './HomeIcon'
import ServiceNotice from './ServiceNotice'
import UniversityLockup from './UniversityLockup'
import { isDesktopApp, isIosApp } from '../desktopApp'
import { ADMIN_PATH } from '../bdeApi'

// « Accueil »'s top: the photo to the page's edges, at full strength, fading
// down into the page; over it the logos and the account; then the row of
// icons, the greeting and the day in a sentence, on the page.
//
// - In the phone layout (a phone, a tablet: below 1024px, usePhoneViewport)
//   it stands in for the app's top bar.
// - `wide` (beside the sidebar): no logos or account, the sidebar has them;
//   larger icons and greeting, the text as wide as the cards
//   (max-w-[1320px], HomeDraftPage). The page scrolls in its column there,
//   which the photo's parallax follows (overrides.css). On the website the
//   photo runs on to the window's left edge, under the floating sidebar;
//   not in the desktop app, whose sidebar is the window's own material.
//
// - The logos sit straight on the photo, in white there (overrides.css), in
//   their own colours without one. Not in the iOS app: the app is Tafac, its
//   icon says so.
// - The account button is the student's own face when there is a photo (the
//   one picked in Mon compte, else the university's), as the sidebar's on a
//   wide screen; their initial without one. Signing out is in Mon compte.
// - Each icon is a way in (`icons`: { id, src, rotate, label, onPress }, the
//   ones there are: src/homeIconActions.js), with room for a finger.
// - The day's sentence comes a moment after the page (`briefingPending`):
//   its two lines are kept for it meanwhile, so nothing under it moves when
//   it arrives. With nothing to say, no room is kept.
// - The photo is behind the page: it goes up at half the page's speed, and
//   always ends in a fade (overrides.css, .home-phone-photo).
// - « Administration » (`showAdministration`: an admin or a BDE's manager,
//   on the website): the admin panel (/bde/admin, a page of its own, so a
//   link), top right; on a phone the shield alone, beside the account.
// - In the iOS app the account button is of the system's glass
//   (data-ios-glass, src/iosGlass.js): the photo shows through it as the
//   page scrolls.
// - In the iOS app the photo goes up behind the status bar, under a haze of
//   the page's colour for the clock to read (overrides.css, « iOS app ·
//   status bar »).
// - Without `onOpenAccount` (the admin panel's editor, which shows a page
//   without the app around it) the account is drawn, not a button.
function HomePhoneHeader({
  wide = false,
  greeting,
  briefing = null,
  briefingPending = false,
  wallpaper = null,
  icons = [],
  establishment = null,
  showUniversityLogo = true,
  logoSource = 'establishment',
  userName = '',
  profilePhotoSrc = null,
  onOpenAccount = null,
  showAdministration = false,
  // Another page's top in the same look (« Vie étudiante »): `badge` above
  // the title in the icons' place, `titleId` its title's id,
  // `titleFontFamily` its font (the BDE's own).
  badge = null,
  titleId = 'home-draft-title',
  titleFontFamily = null,
  // That page in the admin panel's editor (BdePageEditor): `coverAction`,
  // the photo's own button, over it (top right; on a phone under the
  // account, clear of the logos); `emptyPhoto`, the photo's room kept
  // without one, drawn as an empty slot (overrides/admin/editor.css).
  coverAction = null,
  emptyPhoto = false,
}) {
  const hasPhoto = Boolean(wallpaper?.src)
  const hasPhotoRoom = hasPhoto || emptyPhoto
  const credit = hasPhoto ? wallpaper.credit : null
  const showLogos = !wide && !isIosApp()
  const underSidebar = wide && !isDesktopApp()
  const initial = (userName || '?').trim().charAt(0).toUpperCase()
  const glass = hasPhoto ? 'home-phone-glass' : 'glass-solid'
  const accountClasses = `inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full p-0 text-text ${profilePhotoSrc ? 'home-phone-portrait' : glass}`
  const accountFace = profilePhotoSrc
    ? <img src={profilePhotoSrc} alt="" className="block size-full object-cover" />
    : <span className="font-body text-[15px] font-semibold leading-none" aria-hidden="true">{initial}</span>
  // Solid glass on any photo, the panel's touch of blue (overrides/admin/
  // theme.css). On a phone, the shield alone, as round as the account.
  const administration = showAdministration ? (
    <a
      href={ADMIN_PATH}
      aria-label={wide ? undefined : 'Administration'}
      title={wide ? undefined : 'Administration'}
      className={`group glass-solid admin-dotted inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-body text-[14px] font-medium leading-none text-text no-underline transition-[transform,background-color] duration-200 ease-out hover:bg-brand-subtle active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text ${wide ? 'h-10 px-3.5' : 'admin-dotted-round size-10'}`}
    >
      <Icon icon="ph:shield-check" className="admin-accent size-[17px] transition-transform duration-200 ease-out group-hover:scale-110" aria-hidden="true" />
      {wide ? 'Administration' : null}
    </a>
  ) : null

  return (
    <header className={`home-phone-header relative ${wide ? `home-phone-header-wide -mx-6 px-6 pb-2 ${underSidebar ? 'home-phone-header-under-sidebar' : ''}` : '-mx-3 px-5 pb-1'}`} data-photo={hasPhoto ? '' : undefined}>
      {hasPhoto ? (
        <div className="home-phone-photo-frame" aria-hidden="true">
          <div
            className="home-phone-photo"
            style={{ backgroundImage: `url("${wallpaper.src}")`, ...(wallpaper.position ? { backgroundPosition: wallpaper.position } : null) }}
          />
          <div className="home-phone-photo-haze" />
        </div>
      ) : emptyPhoto ? (
        <div className="home-phone-photo-frame" aria-hidden="true">
          <div className="home-phone-photo home-phone-photo-empty" />
        </div>
      ) : null}

      {wide ? (
        coverAction || administration ? <div className="relative max-w-[1320px]"><div className="absolute right-0 top-0 z-10">{coverAction ?? administration}</div></div> : null
      ) : (
      <div className={`relative flex items-center gap-2 ${showLogos ? 'justify-between' : 'justify-end'}`}>
        {showLogos ? <UniversityLockup variant="phone" establishment={establishment} showLogo={showUniversityLogo} logoSource={logoSource} /> : null}
        <div className="flex min-w-0 items-center gap-2">
        {administration}
        {onOpenAccount ? (
          <button
            type="button"
            aria-label="Mon compte"
            data-ios-glass=""
            onClick={onOpenAccount}
            className={`${accountClasses} cursor-pointer transition-transform duration-150 ease-out active:scale-[0.92] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text`}
          >
            {accountFace}
          </button>
        ) : <span className={accountClasses} aria-hidden="true">{accountFace}</span>}
        </div>
      </div>
      )}
      {!wide && coverAction ? <div className="absolute right-5 top-[calc(70px+var(--status-bar))] z-10">{coverAction}</div> : null}

      <div className={`relative empty:hidden ${wide ? 'max-w-[1320px]' : 'mt-3'}`}>
        <ServiceNotice />
      </div>

      <div className={`home-phone-text relative ${wide ? `max-w-[1320px] ${hasPhotoRoom ? 'mt-[92px]' : 'mt-10'}` : hasPhotoRoom ? 'mt-[72px]' : 'mt-7'}`}>
        {badge ? <div className="mb-2">{badge}</div> : icons.length > 0 ? (
          <div className={`-ml-1.5 flex items-center ${wide ? 'gap-0.5' : ''}`}>
            {icons.map(({ id, src, rotate, label, onPress }, index) => (
              <button
                key={id}
                type="button"
                aria-label={label}
                onClick={onPress}
                className={`group relative flex shrink-0 cursor-pointer items-center justify-center rounded-xl border-0 bg-transparent p-0 transition-transform duration-150 ease-out active:scale-[0.88] focus-visible:outline-2 focus-visible:outline-text ${wide ? 'h-12 w-11 hover:z-10' : 'h-11 w-10'}`}
              >
                {/* On arrival the icons come into focus one after the other
                    (.home-icon-deal), each turning once as it lands. */}
                <span className="home-icon-deal block" style={{ '--i': index, '--r': `${rotate}deg`, transform: 'rotate(var(--r))' }}>
                  {/* Hovered (a pointer, so beside the sidebar), an icon
                      grows a little with a springy overshoot. */}
                  <HomeIcon
                    src={src}
                    size={wide ? 36 : 28}
                    order={index}
                    className={wide ? 'block size-9 select-none transition-transform duration-[450ms] ease-[cubic-bezier(0.34,1.8,0.5,1)] group-hover:scale-[1.15] motion-reduce:transition-none' : 'block size-7 select-none'}
                  />
                </span>
              </button>
            ))}
          </div>
        ) : null}
        <h1 id={titleId} style={titleFontFamily ? { fontFamily: titleFontFamily } : undefined} className={`m-0 mt-1 font-display font-bold ${wide ? 'text-[36px]' : 'text-[30px]'} leading-[1.1] tracking-[-0.015em] text-text`}>{greeting}</h1>
        {/* The sentence's room (15px, 1.35), there before it is: two lines
            on a phone, one where it fits in one (a tablet, a computer). */}
        {briefingPending || briefing ? <div className="mt-1.5 min-h-[20.25px] max-sm:min-h-[40.5px]">{briefing}</div> : null}
        {credit?.author ? (
          <a
            className="mt-2 inline-block max-w-full truncate font-body text-[11px] font-medium leading-4 text-text-muted no-underline"
            href={credit.url || undefined}
            target="_blank"
            rel="noreferrer"
          >
            Photo : {credit.author}{credit.license ? `, ${credit.license}` : ''}
          </a>
        ) : null}
      </div>
    </header>
  )
}

export default HomePhoneHeader
