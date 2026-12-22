import type { ApiErrorCode } from "../shared/api";
import type { ThemeId } from "../shared/themes";

/** All user-facing strings live here, so a second language is one more object. */
export const texts = {
  tagline: "Familjens frågesport",
  loading: "Laddar …",
  unknownError: "Något gick fel. Försök igen.",

  home: {
    pin: "Spelkod",
    join: "Gå med",
    login: "Logga in för att skapa quiz",
    toQuizzes: "Till mina quiz",
    version: (revision: string) => `Version ${revision}`,
  },

  game: {
    questionOf: (number: number, count: number) => `Fråga ${number} av ${count}`,
  },

  play: {
    nickname: "Ditt namn",
    join: "Gå med",
    connecting: "Ansluter …",
    reconnecting: "Återansluter …",
    notFound: "Det finns inget spel med den koden.",
    removed: "Du har tagits bort från spelet.",
    closed: "Spelet är avslutat.",
    toStart: "Till startsidan",
    joinErrors: {
      "nickname-taken": "Namnet är upptaget. Välj ett annat.",
      "nickname-invalid": "Namnet måste vara 1–15 tecken.",
      "game-over": "Spelet är redan slut.",
    },
    points: (score: number) => `${score} poäng`,
    youAreIn: "Du är med!",
    seeYourName: "Ser du ditt namn på skärmen?",
    getReady: "Gör dig redo …",
    answerSent: "Svaret är registrerat. Väntar på de andra …",
    correct: "Rätt!",
    wrong: "Fel",
    noAnswer: "Tiden tog slut",
    pointsEarned: (points: number) => `+${points} poäng`,
    correctWas: "Rätt svar:",
    rank: (rank: number, count: number) => `Plats ${rank} av ${count}`,
    sharedRank: (rank: number, count: number) => `Delad plats ${rank} av ${count}`,
    lookAtScreen: "Titta på skärmen!",
    finished: "Spelet är slut",
  },

  start: {
    title: "Starta spel",
    theme: "Tema",
    shuffle: "Blanda svaren",
    shuffleHint: "Varje fråga får en ny svarsordning, samma på alla skärmar.",
    on: "På",
    off: "Av",
    questions: "Frågorna",
    shuffleQuestions: "Blanda frågorna",
    shuffleQuestionsHint: "Frågorna kommer i slumpad ordning.",
    amount: "Antal frågor",
    amountHint: "Några blir ett slumpat urval, nytt för varje spel.",
    all: "Alla",
    some: "Några",
    fewer: "Färre",
    more: "Fler",
    ofQuestions: (count: number) => `av ${count} frågor`,
    answerTime: "Svarstid",
    answerTimeHint: "Så länge man kan svara på varje fråga.",
    asInQuiz: "Som i quizet",
    seconds: (count: number) => `${count} s`,
    readingTime: "Lästid",
    readingTimeHint: "Så länge frågan visas ensam innan svaren kommer.",
    pace: "Poäng och tempo",
    speed: "Snabba svar ger fler poäng",
    speedHint: "Av: varje rätt svar ger 1000 poäng.",
    scoreboard: "Visa ställningen mellan frågorna",
    scoreboardHint: "Av: ställningen sparas till slutet.",
    advance: "Gå vidare automatiskt",
    advanceHint: "Så länge svaret och ställningen visas innan spelet fortsätter.",
    open: "Öppna spelet",
    opening: "Öppnar …",
    /** Illustration inside the small theme pictures. */
    pictureQuestion: "Vilken stad?",
    pictureAnswers: ["Kiruna", "Lund", "Umeå", "Visby"],
  },

  host: {
    notFound: "Spelet finns inte längre.",
    notHost: "Bara den som startade spelet kan visa den här skärmen.",
    toQuizzes: "Till alla quiz",
    joinAt: "Gå med på",
    pin: "Spelkod",
    qrAlt: "QR-kod för att gå med i spelet",
    waiting: "Väntar på spelare …",
    playerCount: (count: number) => (count === 1 ? "1 spelare" : `${count} spelare`),
    remove: (nickname: string) => `Ta bort ${nickname}`,
    start: "Starta",
    answered: (count: number) => `av ${count} har svarat`,
    showScoreboard: "Visa ställningen",
    showPodium: "Visa vinnarna",
    scoreboard: "Ställning",
    nextQuestion: "Nästa fråga",
    podium: "Vinnare",
    finish: "Avsluta",
    pause: "Pausa",
  },

  themes: {
    classic: "Klassiskt",
    neon: "Neon",
  } satisfies Record<ThemeId, string>,

  nav: {
    quizzes: "Quiz",
    admin: "Konton",
    logout: "Logga ut",
  },

  login: {
    title: "Logga in eller skapa konto",
    google: "Fortsätt med Google",
    opening: "Öppnar Google …",
    explanation: "Har du inget konto får du ett när du fortsätter. Andra som skapar quiz ser ditt namn när du delar ett quiz.",
    failed: "Det gick inte att logga in med Google. Försök igen.",
    back: "Tillbaka",
  },

  /** The page about personal data. What it says has to stay true. */
  privacy: {
    title: "Så används dina uppgifter",
    back: "← Till startsidan",
    sections: [
      { title: "När du spelar", body: "Du behöver inget konto. Namnet du spelar med försvinner när spelet är slut." },
      {
        title: "När du loggar in med Google",
        body: "Kohaat får ditt namn och din e-postadress. Kohaat får aldrig ditt lösenord och ser inget annat i ditt Google-konto.",
      },
      {
        title: "Vad de används till",
        body: "Uppgifterna används för att logga in dig och för att visa vem som har gjort ett quiz. De lämnas inte vidare. En kaka håller dig inloggad i högst 30 dagar.",
      },
      {
        title: "Vem som ser dem",
        body: "Andra som skapar quiz ser ditt förnamn när du delar ett quiz. Administratören ser hela ditt namn, din e-postadress och alla dina quiz.",
      },
    ],
    removalTitle: "Ta bort dem",
    removal: (email: string) => `Skriv till ${email} så tas ditt konto bort, med alla dina quiz.`,
  },

  quizzes: {
    title: "Mina quiz",
    sharedByOthers: "Delade av andra",
    othersPrivate: "Andras privata quiz",
    private: "Privat",
    shared: "Delat",
    nowShared: (title: string) => `Nu kan alla som skapar quiz se, spela och exportera ${title}.`,
    nowPrivate: (title: string) => `Nu är det bara du och administratören som ser ${title}.`,
    nowOnlyYours: (title: string) => `Nu är det bara du som ser ${title}.`,
    nowOnlyTheirs: (owner: string, title: string) => `Nu är det bara ${owner} och administratören som ser ${title}.`,
    confirmStop: (title: string, owner: string) => `Sluta dela ${title}? Bara ${owner} kan dela det igen.`,
    confirmStopYes: "Ja, sluta dela",
    changeFailed: "Det gick inte att ändra. Försök igen.",
    gone: "Quizet finns inte längre, eller så har den som skapade det slutat dela det.",
    create: "Nytt quiz",
    start: "Starta",
    import: "Importera",
    imported: (title: string) => `Quizet ${title} har importerats. Det är privat.`,
    empty: "Du har inga quiz än. Skapa det första!",
    noneShared: "Ingen har delat något quiz än.",
    questionCount: (count: number) => (count === 1 ? "1 fråga" : `${count} frågor`),
    by: (owner: string) => `av ${owner}`,
    edit: "Redigera",
    view: "Visa",
    export: "Exportera",
    delete: "Ta bort",
    confirmDelete: (title: string) => `Ta bort quizet ${title}? Det går inte att ångra.`,
    confirmYes: "Ja, ta bort",
    cancel: "Avbryt",
    deleted: (title: string) => `Quizet ${title} har tagits bort.`,
    welcome: (name: string) => `Välkommen, ${name}! Nu har du ett konto.`,
  },

  editor: {
    newTitle: "Nytt quiz",
    readOnly: "Du kan titta på det här quizet men inte ändra det.",
    quizTitle: "Titel",
    description: "Beskrivning (valfri)",
    question: (number: number) => `Fråga ${number}`,
    questionText: "Frågetext",
    answers: "Svar",
    answer: (number: number) => `Svar ${number}`,
    correct: "Rätt svar",
    markCorrect: (number: number) => `Markera svar ${number} som rätt`,
    addAnswer: "Lägg till svar",
    removeAnswer: (number: number) => `Ta bort svar ${number}`,
    timeLimit: "Tid",
    seconds: (count: number) => `${count} sekunder`,
    image: "Bild",
    addImage: "Lägg till bild",
    replaceImage: "Byt bild",
    removeImage: "Ta bort bild",
    uploading: "Laddar upp …",
    imageFailed: "Bilden kunde inte läsas. Prova en annan bild.",
    moveUp: "Flytta upp",
    moveDown: "Flytta ner",
    duplicate: "Kopiera",
    deleteQuestion: "Ta bort",
    addQuestion: "Lägg till fråga",
    save: "Spara",
    saving: "Sparar …",
    saved: "Sparat",
    unsaved: "Osparade ändringar",
    back: "Tillbaka till alla quiz",
    confirmLeave: "Du har osparade ändringar. Vill du lämna sidan ändå?",
    problems: {
      title: "Quizet behöver en titel (högst 100 tecken).",
      description: "Beskrivningen får vara högst 500 tecken.",
      questions: "Ett quiz får ha högst 100 frågor.",
      text: (number: number) => `Fråga ${number} saknar frågetext (högst 300 tecken).`,
      answers: (number: number) => `Fråga ${number}: alla svar måste fyllas i (högst 100 tecken).`,
      correct: (number: number) => `Fråga ${number} saknar ett rätt svar.`,
      timeLimit: (number: number) => `Fråga ${number} har en ogiltig tid.`,
      image: (number: number) => `Fråga ${number} har en ogiltig bild.`,
    },
  },

  admin: {
    title: "Konton",
    adminBadge: "Administratör",
    you: "du",
    delete: "Ta bort",
    cancel: "Avbryt",
    confirmYes: "Ja, ta bort",
    count: (quizzes: number, shared: number) => {
      if (quizzes === 0) return "Inga quiz";
      if (shared === 0) return `${quizzes} quiz`;
      if (quizzes === 1) return "1 quiz, delat";
      return `${quizzes} quiz, ${shared} ${shared === 1 ? "delat" : "delade"}`;
    },
    confirmDelete: (fullName: string, name: string, quizzes: number, shared: number) => {
      let sharedPart = "";
      if (shared > 0) {
        if (quizzes === 1) sharedPart = ", och det är delat";
        else if (shared === quizzes) sharedPart = ", och alla är delade";
        else sharedPart = `, och ${shared} av dem är ${shared === 1 ? "delat" : "delade"}`;
      }
      const gone = quizzes === 0 ? "Kontot har inga quiz." : `${quizzes} quiz försvinner med kontot${sharedPart}.`;
      return `Ta bort ${fullName}? ${gone} Det går inte att ångra. ${name} kan logga in igen och får då ett nytt, tomt konto.`;
    },
    deleted: (fullName: string) => `Kontot ${fullName} har tagits bort.`,
    alone: "Ingen annan har något konto än.",
  },

  errors: {
    "bad-request": "Förfrågan var felaktig.",
    unauthorized: "Du behöver logga in.",
    forbidden: "Du har inte behörighet till det här.",
    "not-found": "Hittades inte.",
    "rate-limited": "För många försök. Vänta några minuter och försök igen.",
    "cannot-delete-self": "Du kan inte ta bort ditt eget konto.",
    "quiz-invalid": "Quizet kunde inte sparas. Kontrollera innehållet.",
    "image-invalid": "Bilden kunde inte läsas.",
    "image-too-large": "Bilden är för stor.",
    "import-invalid": "Filen är inte ett giltigt Kohaat-quiz.",
    "quiz-empty": "Quizet har inga frågor än.",
    "game-not-found": "Det finns inget spel med den koden.",
  } satisfies Record<ApiErrorCode, string>,
};
