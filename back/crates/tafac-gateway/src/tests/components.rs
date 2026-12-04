// A university of components, as Rennes is (Campus::component_settings):
// the grades are the IUT's alone, and the student's component is found in
// ADE's tree (the path of the group they follow). The gateway's memory
// holds it (session/memory.rs), not the cookie: a session the process
// didn't sign in (the app or tafac.fr's server started again, a session of
// Node's) finds it again at its first question that needs it.

use http::header::CONTENT_TYPE;
use http::HeaderMap;

use super::{ask, asked, cookie_set, error_of, never, unavailable, LOGIN, POST};
use crate::testing::*;
use crate::Gateway;

const GRADES: &str = "/__ent_auth/grades";
// What ADE is asked each time the component is looked for (its tree is
// kept a while, for every student).
const TREE: &str = "/ade/RestApi/portal/projects/1/user/properties/name/PortalResourcesAllSelection";
const DATA: &str = "/scodoc/services/data.php";

// The page's sign-in: the session's cookie.
fn signed_in(gateway: &Gateway) -> String {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    let body = serde_json::json!({ "username": STUDENT, "password": PASSWORD, "university": UNIVERSITY }).to_string();
    let response = block_on(gateway.answer(&asked(&POST, LOGIN, &headers, body.as_bytes()), || None, never)).unwrap();
    assert_eq!(response.status(), 200);
    cookie_set(&response).unwrap()
}

fn has_grades(answer: &serde_json::Value) -> bool {
    answer["authenticated"] == true && answer["grades"]["relevé"]["formsemestre_id"] == 901
}

#[test]
fn a_session_restored_after_a_restart_finds_its_component_again() {
    let campus = campus();
    let cookie = campus.alive();
    // The app (or the server) as it starts: nothing in memory, the cookie
    // from the jar.
    let gateway = campus.component_gateway();
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
    assert_eq!(campus.asked(TREE), 1);
    // Found once: asked again, ADE isn't.
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
    assert_eq!(campus.asked(TREE), 1);

    // Started again, the same cookie: found again, without a sign-in.
    let restarted = campus.component_gateway();
    assert!(has_grades(&ask(&restarted, GRADES, &cookie).unwrap()));
    assert_eq!(campus.posted_to("/cas/login"), 0);
}

#[test]
fn the_component_isnt_looked_for_twice_at_once() {
    let campus = campus();
    let cookie = campus.alive();
    let gateway = std::sync::Arc::new(campus.component_gateway());
    // The home page asks the grades and the photo at once (both ScoDoc's,
    // each with its own turn): one looks for the component, the other
    // waits for what it finds.
    let asking = |path: &'static str| {
        let (gateway, cookie) = (gateway.clone(), cookie.clone());
        std::thread::spawn(move || ask(&gateway, path, &cookie))
    };
    let (grades, photo) = (asking(GRADES), asking("/__ent_auth/student-pic?meta=1"));
    assert!(has_grades(&grades.join().unwrap().unwrap()));
    assert!(photo.join().unwrap().is_some());
    assert_eq!(campus.asked(TREE), 1);
}

#[test]
fn a_component_ade_couldnt_tell_is_looked_for_again() {
    let campus = campus();
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    // ADE down as the grades are first asked, and ScoDoc not knowing the
    // student: no component, the error of a service down rather than « no
    // grades here », and nothing kept.
    campus.ade_is_down(true);
    campus.scodoc_knows_nobody(true);
    assert_eq!(error_of(&gateway, GRADES, &cookie), unavailable());
    // Failed lately: the next questions ask neither ADE nor ScoDoc again.
    let (tree, scodoc) = (campus.asked(TREE), campus.asked(DATA));
    assert_eq!(error_of(&gateway, "/__ent_auth/grades?fresh=1", &cookie), unavailable());
    assert_eq!((campus.asked(TREE), campus.asked(DATA)), (tree, scodoc));
    // ADE back, a while later: the next question finds the IUT.
    campus.ade_is_down(false);
    campus.scodoc_knows_nobody(false);
    gateway.memory.age_looks();
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
}

#[test]
fn ade_down_the_grades_come_from_scodoc_which_knows_the_student() {
    let campus = campus();
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    // ADE down after a restart: ScoDoc, the IUT's alone, gives the student
    // their report: they are the IUT's, kept as if ADE had said so.
    campus.ade_is_down(true);
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
    let tree = campus.asked(TREE);
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
    assert!(ask(&gateway, "/__ent_auth/student-pic?meta=1", &cookie).is_some());
    // Found: ADE isn't asked again, even back and a while later.
    campus.ade_is_down(false);
    gateway.memory.age_looks();
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
    assert_eq!(campus.asked(TREE), tree);
}

#[test]
fn a_hung_ade_is_waited_for_once_not_at_every_question() {
    let campus = campus();
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    // ADE takes the request and never answers: the first question waits
    // for the look's patience, not the service's, then ScoDoc tells.
    campus.ade_hangs(true);
    let started = std::time::Instant::now();
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
    assert!(started.elapsed() < std::time::Duration::from_secs(5), "{:?}", started.elapsed());
    // The next ones don't wait for it at all.
    let started = std::time::Instant::now();
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
    assert!(started.elapsed() < std::time::Duration::from_secs(1), "{:?}", started.elapsed());
}

#[test]
fn a_hung_ade_and_a_student_scodoc_doesnt_know_wait_once() {
    let campus = campus();
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    campus.ade_hangs(true);
    campus.scodoc_knows_nobody(true);
    let started = std::time::Instant::now();
    assert_eq!(error_of(&gateway, GRADES, &cookie), unavailable());
    assert!(started.elapsed() < std::time::Duration::from_secs(5), "{:?}", started.elapsed());
    let started = std::time::Instant::now();
    assert_eq!(error_of(&gateway, "/__ent_auth/grades?fresh=1", &cookie), unavailable());
    assert!(started.elapsed() < std::time::Duration::from_secs(1), "{:?}", started.elapsed());
}

#[test]
fn a_student_of_another_component_is_asked_for_at_scodoc_a_few_times_then_no_more() {
    let campus = campus();
    campus.ade_lists_another_group(true);
    campus.scodoc_knows_nobody(true);
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    assert_eq!(error_of(&gateway, GRADES, &cookie), unavailable());
    // ADE named no component: ScoDoc asked, which doesn't know them.
    let once = campus.asked(DATA);
    assert!(once > 0);
    let asked = campus.asked(TREE);
    // Not again at once.
    assert_eq!(error_of(&gateway, "/__ent_auth/grades?fresh=1", &cookie), unavailable());
    assert_eq!(campus.asked(DATA), once);
    // A while later, twice more; then never again.
    for tries in 2..=4 {
        gateway.memory.age_looks();
        assert_eq!(error_of(&gateway, "/__ent_auth/grades?fresh=1", &cookie), unavailable());
        assert_eq!(campus.asked(DATA), once * tries.min(3));
    }
    // ADE isn't asked again: it said where the student is.
    assert_eq!(campus.asked(TREE), asked);
}

#[test]
fn an_iut_student_ade_places_nowhere_has_their_grades_from_scodoc() {
    // Nothing selected in ADE (a planning never set up), or a group no
    // component claims: ScoDoc, the IUT's alone, knows the student.
    let campus = campus();
    campus.ade_lists_another_group(true);
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
    let asked = campus.asked(TREE);
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
    assert_eq!(campus.asked(TREE), asked);
}

#[test]
fn a_sign_in_finds_the_component_and_the_grades_need_nothing_more() {
    let campus = campus();
    let gateway = campus.component_gateway();
    let cookie = signed_in(&gateway);
    let tree = campus.asked(TREE);
    assert_eq!(tree, 1);
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
    assert_eq!(campus.asked(TREE), tree);
    // The app started again: its cookie, the component looked for again.
    let restarted = campus.component_gateway();
    assert!(has_grades(&ask(&restarted, GRADES, &cookie).unwrap()));
}

#[test]
fn a_sign_in_while_ade_is_down_finds_the_component_at_the_first_question() {
    let campus = campus();
    let gateway = campus.component_gateway();
    campus.ade_is_down(true);
    let cookie = signed_in(&gateway);
    campus.ade_is_down(false);
    assert!(has_grades(&ask(&gateway, GRADES, &cookie).unwrap()));
}

#[test]
fn an_iut_student_ade_places_nowhere_has_their_grades_once_scodoc_is_back() {
    // ScoDoc down as it is first asked: the same error as to a student it
    // doesn't know. A while later it is asked again, and answers.
    let campus = campus();
    campus.ade_lists_another_group(true);
    campus.scodoc_knows_nobody(true);
    let cookie = campus.alive();
    let gateway = campus.component_gateway();
    assert_eq!(error_of(&gateway, GRADES, &cookie), unavailable());
    campus.scodoc_knows_nobody(false);
    gateway.memory.age_looks();
    assert!(has_grades(&ask(&gateway, "/__ent_auth/grades?fresh=1", &cookie).unwrap()));
}
