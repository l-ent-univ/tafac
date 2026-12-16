import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseAttendanceQr } from '../src/attendanceQr.js'

const ORIGIN = 'https://sport.example'
const QR = `${ORIGIN}/local/apsolu/attendance/qrcode.php?keycode=abc123`

test('the attendance link passes, rebuilt from its keycode alone', () => {
  assert.equal(parseAttendanceQr(QR, ORIGIN), QR)
  assert.equal(parseAttendanceQr(`${QR}&next=https://evil.example#x`, ORIGIN), QR)

  const encoded = `${ORIGIN}/local/apsolu/attendance/qrcode.php?keycode=a%2Bb%3D`
  assert.equal(parseAttendanceQr(encoded, ORIGIN), encoded)
})

test('anything else is refused', () => {
  for (const text of [
    'https://evil.example/local/apsolu/attendance/qrcode.php?keycode=abc',
    'https://sport.example.evil.example/local/apsolu/attendance/qrcode.php?keycode=abc',
    'http://sport.example/local/apsolu/attendance/qrcode.php?keycode=abc',
    `${ORIGIN}/login/index.php?keycode=abc`,
    `${ORIGIN}/local/apsolu/attendance/qrcode.php?id=3`,
    `${ORIGIN}/local/apsolu/attendance/qrcode.php?keycode=`,
    'pas une adresse',
    '',
    undefined,
    ['a', 'b'],
  ]) {
    assert.equal(parseAttendanceQr(text, ORIGIN), null, String(text))
  }

  assert.equal(parseAttendanceQr(QR, null), null)
})

// The gateway has its own copy of the site's address (launch/targets.rs).
test('the gateway and the page name the same APSOLU site', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const [, origin] = read('universities/univ-rennes/shared.js').match(/attendanceQrOrigin = '([^']+)'/)
  assert.ok(read('back/crates/tafac-gateway/src/launch/targets.rs').includes(`attendance_qr: Some("${origin}")`))
})
