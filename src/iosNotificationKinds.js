// The notifications the iOS app can send (src/iosNotifications.js), as
// Réglages › Notifications (NotificationsSettings) and the first launch
// (IosOnboarding) show them: a row's label and icon, and what one says, as
// the app words it (src-tauri/src/notifications.rs).
import gradesIcon from './assets/home-icons/grades.png'
import assiduityIcon from './assets/home-icons/assiduity.png'
import calendarIcon from './assets/home-icons/calendar.png'
import homeworkIcon from './assets/home-icons/homework.png'
import mailIcon from './assets/home-icons/mail.png'

// Each with its own picture, Accueil's (src/assets/home-icons), the app's
// icon small in its corner, as iOS shows a message's sender. In the order
// the rows are.
export const NOTIFICATION_KINDS = [
  { id: 'grades', label: 'Nouvelles notes', icon: 'ph:chart-pie-slice', picture: gradesIcon, title: 'Nouvelle note en R5.07', body: 'Contrôle 2' },
  { id: 'absences', label: 'Absences et retards', icon: 'ph:user-check', picture: assiduityIcon, title: 'Absence enregistrée', body: 'R5.12 · mar. 1 déc., 8h15–10h15' },
  { id: 'planning', label: 'Emploi du temps', icon: 'ph:calendar-blank', picture: calendarIcon, title: 'Cours déplacé : R5.07', body: 'mer. 2 déc., 10h15 → 14h00–16h00' },
  { id: 'moodle', label: 'Travaux Moodle', icon: 'ph:graduation-cap', picture: homeworkIcon, title: 'Devoir à rendre en Droit', body: 'Dossier · pour ven. 4 déc., 23h59' },
  { id: 'mail', label: 'Nouveaux mails', icon: 'ph:envelope-simple', picture: mailIcon, title: 'Scolarité', body: 'Calendrier des jurys' },
]
