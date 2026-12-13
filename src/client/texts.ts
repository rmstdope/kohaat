import type { ApiErrorCode } from "../shared/api";

/** All user-facing strings live here, so a second language is one more object. */
export const texts = {
  tagline: "Familjens frågesport",
  loading: "Laddar …",
  unknownError: "Något gick fel. Försök igen.",

  home: {
    underConstruction: "Spelet är under uppbyggnad. Snart kan du gå med i ett spel här.",
    login: "Logga in för att skapa quiz",
    toQuizzes: "Till mina quiz",
  },

  status: {
    revision: "Version",
    starts: "Antal serverstarter",
    connection: "Anslutning",
    connected: "Ansluten",
    reconnecting: "Återansluter …",
    roundTrip: "Svarstid",
    reconnects: "Återanslutningar",
  },

  nav: {
    quizzes: "Quiz",
    admin: "Konton",
    logout: "Logga ut",
  },

  login: {
    title: "Logga in",
    username: "Användarnamn",
    password: "Lösenord",
    submit: "Logga in",
    back: "Tillbaka",
  },

  quizzes: {
    title: "Quiz",
    comingSoon: "Här kommer du snart att kunna skapa och starta quiz.",
  },

  admin: {
    title: "Konton",
    newAccount: "Nytt konto",
    create: "Skapa konto",
    created: (username: string) => `Kontot ${username} har skapats.`,
    passwordHint: "Minst 8 tecken.",
    adminBadge: "Administratör",
    you: "du",
    resetPassword: "Byt lösenord",
    newPassword: "Nytt lösenord",
    save: "Spara",
    cancel: "Avbryt",
    passwordChanged: (username: string) => `Lösenordet för ${username} har bytts.`,
    delete: "Ta bort",
    confirmDelete: (username: string) => `Ta bort ${username}?`,
    confirmYes: "Ja, ta bort",
    deleted: (username: string) => `Kontot ${username} har tagits bort.`,
  },

  errors: {
    "bad-request": "Förfrågan var felaktig.",
    unauthorized: "Du behöver logga in.",
    forbidden: "Du har inte behörighet till det här.",
    "not-found": "Hittades inte.",
    "rate-limited": "För många försök. Vänta några minuter och försök igen.",
    "invalid-credentials": "Fel användarnamn eller lösenord.",
    "username-invalid": "Användarnamnet måste vara 1–30 tecken.",
    "username-taken": "Användarnamnet är upptaget.",
    "password-too-short": "Lösenordet måste vara minst 8 tecken.",
    "cannot-delete-self": "Du kan inte ta bort ditt eget konto.",
  } satisfies Record<ApiErrorCode, string>,
};
