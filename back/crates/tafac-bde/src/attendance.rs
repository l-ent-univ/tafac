// « J'y vais » as the BDE reads it (« Participants », in its editor): how
// many go, the formations they come from, the days they said it. Never
// who: the server keeps no login for it (lib.rs: attendee) and no route
// answers one. What the BDE's admins and managers do see:
//
// - `total`: how many go, exact and as it stands now, whatever it is (one
//   or two included): the BDE plans with it;
// - a breakdown, by formation or by day, only in groups of FEWEST or
//   more: a smaller group is added to another or only said to be few.
//
// A formation is the one the student's page said (their group's, as they
// resolve their BDE): the server doesn't check it with the university.
//
// - `formations`: those with FEWEST or more, most first; the rest, all
//   together, as `others` (FEWEST or more), or `othersFew` (fewer). Only
//   for an event for the whole establishment (`with_formations`): the
//   others are their BDE's own students, one formation (or its
//   establishment's, as they resolve it), nothing to break down.
// - `days`: how many said it each day (UTC days since 1970), a day with
//   fewer than FEWEST added to the next one, the last few to the last day
//   shown; nothing while the total is under FEWEST. Marks from before the
//   days were kept are left out of them (not out of the total).

use serde_json::{json, Value};

pub(crate) const FEWEST: i64 = 3;

const DAY_MS: i64 = 24 * 60 * 60 * 1000;

pub(crate) fn day_of(ms: i64) -> i64 {
    ms.div_euclid(DAY_MS)
}

pub(crate) fn detail(by_formation: &[(Option<String>, i64)], by_day: &[(Option<i64>, i64)], with_formations: bool) -> Value {
    let total: i64 = by_formation.iter().map(|(_, count)| count).sum();
    if total < FEWEST {
        return json!({ "total": total, "formations": [], "others": 0, "othersFew": false, "days": [] });
    }
    let mut shown: Vec<(&str, i64)> = by_formation
        .iter()
        .filter(|_| with_formations)
        .filter_map(|(formation, count)| formation.as_deref().filter(|_| *count >= FEWEST).map(|formation| (formation, *count)))
        .collect();
    shown.sort_by(|left, right| right.1.cmp(&left.1).then(left.0.cmp(right.0)));
    let others = if with_formations { total - shown.iter().map(|(_, count)| count).sum::<i64>() } else { 0 };
    let mut days: Vec<(i64, i64)> = Vec::new();
    let mut waiting = 0;
    for (day, count) in by_day.iter().filter_map(|(day, count)| day.map(|day| (day, *count))) {
        waiting += count;
        if waiting >= FEWEST {
            days.push((day, waiting));
            waiting = 0;
        }
    }
    if waiting > 0 {
        if let Some(last) = days.last_mut() {
            last.1 += waiting;
        }
    }
    json!({
        "total": total,
        "formations": shown.iter().map(|(formation, count)| json!({ "formation": formation, "count": count })).collect::<Vec<_>>(),
        "others": if others >= FEWEST { others } else { 0 },
        "othersFew": others > 0 && others < FEWEST,
        "days": days.iter().map(|(day, count)| json!({ "day": day, "count": count })).collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn formations(list: &[(Option<&str>, i64)]) -> Vec<(Option<String>, i64)> {
        list.iter().map(|(formation, count)| (formation.map(str::to_string), *count)).collect()
    }

    #[test]
    fn under_the_fewest_only_the_total_is_said() {
        let detail = detail(&formations(&[(Some("but-mmi"), 2)]), &[(Some(1), 2)], true);
        assert_eq!(detail, json!({ "total": 2, "formations": [], "others": 0, "othersFew": false, "days": [] }));
    }

    #[test]
    fn small_formations_go_together_and_a_few_are_only_said_to_be_few() {
        let detail = detail(&formations(&[(Some("but-mmi"), 12), (Some("but-info"), 2), (Some("but-gea"), 4), (None, 1)]), &[], true);
        assert_eq!(detail["formations"], json!([{ "formation": "but-mmi", "count": 12 }, { "formation": "but-gea", "count": 4 }]));
        // 2 and 1 (no formation said): 3 together, shown as « others ».
        assert_eq!((detail["others"].as_i64(), detail["othersFew"].as_bool()), (Some(3), Some(false)));
        let few = detail_of(&[(Some("a"), 5), (Some("b"), 1)]);
        assert_eq!((few["others"].as_i64(), few["othersFew"].as_bool()), (Some(0), Some(true)));
    }

    fn detail_of(list: &[(Option<&str>, i64)]) -> Value {
        detail(&formations(list), &[], true)
    }

    #[test]
    fn a_quiet_day_waits_for_the_next_and_the_last_few_join_the_last_day() {
        let detail = detail(&formations(&[(Some("but-mmi"), 9)]), &[(None, 1), (Some(10), 1), (Some(11), 4), (Some(12), 2), (Some(13), 1)], true);
        assert_eq!(detail["days"], json!([{ "day": 11, "count": 5 }, { "day": 13, "count": 3 }]));
        let ends_quiet = super::detail(&formations(&[(Some("but-mmi"), 6)]), &[(Some(1), 5), (Some(2), 1)], true);
        assert_eq!(ends_quiet["days"], json!([{ "day": 1, "count": 6 }]));
    }

    #[test]
    fn an_event_for_its_bdes_own_students_has_no_formations_to_break_down() {
        let detail = detail(&formations(&[(Some("but-mmi"), 8), (Some("but-info"), 5)]), &[(Some(3), 13)], false);
        assert_eq!((&detail["total"], &detail["formations"], &detail["others"], &detail["othersFew"]), (&json!(13), &json!([]), &json!(0), &json!(false)));
        assert_eq!(detail["days"], json!([{ "day": 3, "count": 13 }]));
    }

    #[test]
    fn days_are_counted_in_utc() {
        assert_eq!(day_of(0), 0);
        assert_eq!(day_of(DAY_MS - 1), 0);
        assert_eq!(day_of(-1), -1);
    }
}
