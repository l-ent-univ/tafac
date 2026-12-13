// A BDE's events: read as an admin, a manager or a secretary sends one, checked, and
// given back as the page reads them. Its students see them on their « Vie
// étudiante » page and in their planning, among their classes.
//
// As sent and as answered:
//
//   { title, allDay: false, start, end, place?, description? }
//       a time: `start` and `end` in UTC milliseconds;
//   { title, allDay: true, startDay, endDay, place?, description? }
//       whole days: its first and its last ("YYYY-MM-DD", the same day for
//       one), kept from the first's midnight UTC to the midnight after the
//       last (the page reads the days, never those times).
//
// Answered with its `id`. `place` and `description`: null when none.
// `wide`: for the BDE's whole establishment (every student of it sees it,
// whatever BDE they have), false when not said. `internal`: for the BDE's
// team only (managers, secretaries, members: their planning; no « J'y
// vais »), false when not said;
// never both. `ticketUrl`: where its tickets are sold (« Billetterie »),
// an https address of 300 characters at most, « https:// » added when
// left out; null when none.

use serde_json::{json, Map, Value};

use crate::store::Event;

pub const MAX_TITLE_CHARS: usize = 80;
pub const MAX_PLACE_CHARS: usize = 80;
pub const MAX_DESCRIPTION_CHARS: usize = 500;
pub const MAX_TICKET_URL_CHARS: usize = 300;
// An event lasts this many days at most (a weekend away fits).
pub const MAX_DAYS: i64 = 14;
// It starts within this many days.
pub const MAX_DAYS_AHEAD: i64 = 366;
// A BDE holds this many events not over yet at most.
pub const MAX_UPCOMING: i64 = 30;
// Its students get those over for this many days too (their planning's
// weeks just past), the latest MAX_FOR_STUDENTS of all at most.
pub const RECENT_DAYS: i64 = 31;
pub const MAX_FOR_STUDENTS: i64 = MAX_UPCOMING * 2;

pub(crate) const DAY_MS: i64 = 24 * 60 * 60 * 1000;

// Why an event sent is refused: its shape (400 `invalid`), or its dates
// (400 `event_dates`: the end not after the start, too long, over already,
// too far ahead).
#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    Invalid,
    Dates,
}

// The event `body` says, checked against `now`. Its id is left 0.
pub fn read(body: &Value, now: i64) -> Result<Event, Refusal> {
    let Value::Object(fields) = body else { return Err(Refusal::Invalid) };
    let title = match fields.get("title") {
        Some(Value::String(title)) => one_line(title, MAX_TITLE_CHARS).ok_or(Refusal::Invalid)?,
        _ => return Err(Refusal::Invalid),
    };
    let all_day = match fields.get("allDay") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(all_day)) => *all_day,
        Some(_) => return Err(Refusal::Invalid),
    };
    let (start_ms, end_ms) = if all_day { days_of(fields)? } else { times_of(fields)? };
    if end_ms <= start_ms || end_ms - start_ms > MAX_DAYS * DAY_MS || end_ms <= now || start_ms > now + MAX_DAYS_AHEAD * DAY_MS {
        return Err(Refusal::Dates);
    }
    let place = match fields.get("place") {
        None | Some(Value::Null) => None,
        Some(Value::String(place)) if place.trim().is_empty() => None,
        Some(Value::String(place)) => Some(one_line(place, MAX_PLACE_CHARS).ok_or(Refusal::Invalid)?),
        Some(_) => return Err(Refusal::Invalid),
    };
    let description = match fields.get("description") {
        None | Some(Value::Null) => None,
        Some(Value::String(given)) => crate::clean_text(given, MAX_DESCRIPTION_CHARS).map_err(|()| Refusal::Invalid)?,
        Some(_) => return Err(Refusal::Invalid),
    };
    let wide = match fields.get("wide") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(wide)) => *wide,
        Some(_) => return Err(Refusal::Invalid),
    };
    let internal = match fields.get("internal") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(internal)) => *internal,
        Some(_) => return Err(Refusal::Invalid),
    };
    if wide && internal {
        return Err(Refusal::Invalid);
    }
    let ticket_url = match fields.get("ticketUrl") {
        None | Some(Value::Null) => None,
        Some(Value::String(given)) if given.trim().is_empty() => None,
        Some(Value::String(given)) => Some(ticket_url(given).ok_or(Refusal::Invalid)?),
        Some(_) => return Err(Refusal::Invalid),
    };
    Ok(Event { id: 0, title, all_day, start_ms, end_ms, place, description, wide, internal, ticket_url })
}

// A ticket link as typed: an https address of a named host (no address
// of numbers, no login in it), « https:// » added when left out, as the
// URL reads it again; MAX_TICKET_URL_CHARS at most. None for anything
// else (http, javascript:, data:…): students open it as it is.
pub(crate) fn ticket_url(given: &str) -> Option<String> {
    let given = given.trim();
    if given.chars().any(|character| character.is_whitespace() || character.is_control()) {
        return None;
    }
    let with_scheme = if given.contains("://") { given.to_string() } else { format!("https://{given}") };
    let url = url::Url::parse(&with_scheme).ok()?;
    let named = matches!(url.host(), Some(url::Host::Domain(domain)) if domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.'));
    let clean = url.scheme() == "https" && named && url.username().is_empty() && url.password().is_none();
    let text = url.to_string();
    (clean && text.chars().count() <= MAX_TICKET_URL_CHARS).then_some(text)
}

fn times_of(fields: &Map<String, Value>) -> Result<(i64, i64), Refusal> {
    let time = |key: &str| fields.get(key).and_then(Value::as_i64).filter(|ms| (0..=8_640_000_000_000_000).contains(ms)).ok_or(Refusal::Invalid);
    Ok((time("start")?, time("end")?))
}

fn days_of(fields: &Map<String, Value>) -> Result<(i64, i64), Refusal> {
    let day = |key: &str| fields.get(key).and_then(Value::as_str).and_then(day_number).ok_or(Refusal::Invalid);
    let (first, last) = (day("startDay")?, day("endDay")?);
    // The last day before the first: said as dates refused, as a time
    // ending before it starts.
    Ok((first * DAY_MS, (last.max(first - 1) + 1) * DAY_MS))
}

// A line of text: its spaces collapsed, 1 to `max` characters, no control
// character.
fn one_line(given: &str, max: usize) -> Option<String> {
    let text = given.split_whitespace().collect::<Vec<_>>().join(" ");
    let count = text.chars().count();
    ((1..=max).contains(&count) && !text.chars().any(char::is_control)).then_some(text)
}

// The event as the page reads it.
pub fn to_json(event: &Event) -> Value {
    if event.all_day {
        json!({
            "id": event.id,
            "title": event.title,
            "allDay": true,
            "startDay": day_text(event.start_ms.div_euclid(DAY_MS)),
            "endDay": day_text((event.end_ms - 1).div_euclid(DAY_MS)),
            "place": event.place,
            "description": event.description,
            "wide": event.wide,
            "internal": event.internal,
            "ticketUrl": event.ticket_url,
        })
    } else {
        json!({
            "id": event.id,
            "title": event.title,
            "allDay": false,
            "start": event.start_ms,
            "end": event.end_ms,
            "place": event.place,
            "description": event.description,
            "wide": event.wide,
            "internal": event.internal,
            "ticketUrl": event.ticket_url,
        })
    }
}

pub fn list_json(events: &[Event]) -> Value {
    Value::Array(events.iter().map(to_json).collect())
}

// "2026-12-10" as days since 1970-01-01; None for one that isn't a day
// (years 2000 to 2100).
pub(crate) fn day_number(text: &str) -> Option<i64> {
    let bytes = text.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let number = |range: std::ops::Range<usize>| text.get(range).filter(|part| part.bytes().all(|byte| byte.is_ascii_digit())).and_then(|part| part.parse::<i64>().ok());
    let (year, month, day) = (number(0..4)?, number(5..7)?, number(8..10)?);
    if !(2000..=2100).contains(&year) || !(1..=12).contains(&month) || day < 1 {
        return None;
    }
    let days = days_from_civil(year, month, day);
    (civil_from_days(days) == (year, month, day)).then_some(days)
}

pub(crate) fn day_text(days: i64) -> String {
    let (year, month, day) = civil_from_days(days);
    format!("{year:04}-{month:02}-{day:02}")
}

// Days since 1970-01-01 of a date of the Gregorian calendar, and back
// (Howard Hinnant's algorithms).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = (if year >= 0 { year } else { year - 399 }) / 400;
    let of_era = year - era * 400;
    let of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let of_era_days = of_era * 365 + of_era / 4 - of_era / 100 + of_year;
    era * 146_097 + of_era_days - 719_468
}

fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let days = days + 719_468;
    let era = (if days >= 0 { days } else { days - 146_096 }) / 146_097;
    let of_era = days - era * 146_097;
    let year_of_era = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * of_year + 2) / 153;
    let day = of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 { shifted_month + 3 } else { shifted_month - 9 };
    (year_of_era + era * 400 + i64::from(month <= 2), month, day)
}
