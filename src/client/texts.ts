import type { ApiErrorCode } from "../shared/api";
import {
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_ANSWERS,
  MAX_ANSWER_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_QUESTIONS,
  MAX_QUESTION_LENGTH,
  MAX_TITLE_LENGTH,
  MIN_ANSWERS,
  TIME_LIMITS_SECONDS,
} from "../shared/quiz";
import type { ThemeId } from "../shared/themes";

/** ", och 3 av dem är delade", as far as there is anything shared to say. */
function sharedClause(quizzes: number, shared: number): string {
  if (shared === 0) return "";
  if (quizzes === 1) return ", och det är delat";
  if (shared === quizzes) return ", och alla är delade";
  return `, och ${shared} av dem är ${shared === 1 ? "delat" : "delade"}`;
}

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
    deleted: (hadQuizzes: boolean) => (hadQuizzes ? "Ditt konto har tagits bort, med alla dina quiz." : "Ditt konto har tagits bort."),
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

  /** Making an account and logging in with email. */
  email: {
    continue: "Fortsätt med e\u2011post",
    loginTitle: "Logga in med e\u2011post",
    signupTitle: "Skapa konto med e\u2011post",
    name: "Ditt namn",
    nameHint: "Så ser andra vem som har gjort ett quiz du delar.",
    email: "E-post",
    emailHint: "Du får en kod dit.",
    password: "Lösenord",
    passwordHint: "Minst 8 tecken.",
    show: "Visa",
    hide: "Dölj",
    login: "Logga in",
    loggingIn: "Loggar in …",
    noAccount: "Inget konto än?",
    createLink: "Skapa konto",
    create: "Skapa konto",
    sending: "Skickar koden …",
    back: "Tillbaka",
    problems: {
      name: { missing: "Skriv ditt namn.", long: "Namnet får vara högst 30 tecken." },
      email: { invalid: "Skriv en giltig e-postadress." },
      password: { short: "Lösenordet måste vara minst 8 tecken." },
    },
    codeTitle: "Skriv koden från mejlet",
    /** The address stands between the two halves. */
    codeSent: ["Vi har skickat en kod till ", ". Den gäller i 30 minuter."],
    codeUnconfirmed: [
      "Du behöver bekräfta din adress innan du kan logga in. Vi har skickat en ny kod till ",
      ". Den gäller i 30 minuter.",
    ],
    code: "Kod",
    proceed: "Fortsätt",
    noMail: "Inget mejl? Titta i skräpposten, eller ",
    resend: "skicka en ny kod",
    noMailWait: "Inget mejl? Titta i skräpposten. Du kan skicka en ny kod om en minut.",
    wrongAddress: "Fel adress? ",
    changeAddress: "Ändra den",
    resent: "Vi har skickat en ny kod. Den gamla gäller inte längre.",
  },

  /** Choosing a new password when the old one is forgotten. Other words are as in `email`. */
  reset: {
    forgot: "Glömt lösenordet?",
    chooseNew: "Välj ett nytt",
    emailHint: "Du får en kod dit. Sedan väljer du ett nytt lösenord.",
    send: "Skicka kod",
    /** The address stands between the two halves. */
    codeSent: ["Vi har skickat ett mejl till ", ". Har adressen ett konto finns det en kod i mejlet. Den gäller i 30 minuter."],
    resent: "Vi har skickat ett nytt mejl. Den gamla koden gäller inte längre.",
    passwordTitle: "Välj ett nytt lösenord",
    password: "Nytt lösenord",
    save: "Spara",
    saving: "Sparar …",
  },

  /** The mail with the code. */
  mail: {
    subject: (code: string) => `${code} är din kod till Kohaat`,
    intro: "Skriv koden på Kohaat:",
    valid: "Koden gäller i 30 minuter.",
    ignore: "Har du inte försökt skapa ett konto på Kohaat? Då behöver du inte göra något. Ge inte koden till någon.",
  },

  /** The mail with the code for a new password; the subject and how long it holds are as above. */
  resetMail: {
    intro: "Skriv koden på Kohaat för att välja ett nytt lösenord:",
    ignore: "Har du inte bett om ett nytt lösenord? Då behöver du inte göra något. Inget ändras. Ge inte koden till någon.",
  },

  /** To an address that asked for a new password but has no account. */
  noAccountMail: {
    subject: "Det finns inget konto med din adress på Kohaat",
    body: [
      "Någon har bett om ett nytt lösenord till Kohaat med den här adressen, men den har inget konto.",
      "Var det du? Försök med en annan adress, eller skapa ett konto på Kohaat.",
      "Var det inte du? Då behöver du inte göra något.",
    ],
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
        title: "När du skapar konto med e\u2011post",
        body: "Kohaat sparar namnet du väljer och din e-postadress. Lösenordet sparas så att ingen kan läsa det. Blir du inte klar med att skapa kontot tas uppgifterna bort efter ett dygn.",
      },
      {
        title: "När du ansluter en AI-assistent",
        body: "Assistenten läser dina quiz och dem som andra har delat, med namnet på den som har gjort dem. Den kan också skapa, ändra, ta bort och dela dina quiz. När den delar ett quiz ser andra vem som har gjort det, precis som när du delar det själv. Det den läser skickas till företaget bakom den, och där gäller deras regler. Kohaat sparar assistentens namn, vad den får göra, när du anslöt den och när den användes senast, tills du kopplar från den.",
      },
      {
        title: "Vad de används till",
        body: "Uppgifterna används för att logga in dig, för att skicka koder till dig och för att visa vem som har gjort ett quiz. De lämnas inte vidare, utom till AI-assistenter som läser delade quiz och till tjänsten som skickar våra mejl, som får din e-postadress. En kaka håller dig inloggad i högst 30 dagar.",
      },
      {
        title: "Vem som ser dem",
        body: "Andra som skapar quiz ser ditt förnamn, eller namnet du har valt, när du delar ett quiz. Det gör också AI-assistenter som de har anslutit. Administratören ser hela ditt namn, eller namnet du har valt, din e-postadress och alla dina quiz.",
      },
    ],
    removalTitle: "Ta bort dem",
    removal: "Logga in, tryck på ditt namn högst upp och välj Ta bort. Då försvinner kontot och alla dina quiz.",
    /** Said only when the team has set a contact address. */
    removalContact: (email: string) => `Kommer du inte in? Skriv till ${email} så tas det bort.`,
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
    newPassword: "Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter.",
    newPasswordDisconnected:
      "Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter, och dina AI-assistenter har kopplats från.",
    hadAccount: (name: string) => `Du hade redan ett konto, ${name}. Nu är du inloggad, och lösenordet du valde gäller.`,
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
    changedElsewhere:
      "Quizet har ändrats på ett annat ställe sedan du öppnade det. Om du sparar försvinner de ändringarna. Om du hämtar det nya försvinner det du har skrivit här.",
    takeNew: "Hämta det nya",
    saveAnyway: "Spara ändå",
    goneElsewhere: "Quizet har tagits bort på ett annat ställe. Det du har skrivit finns bara här.",
    saveAsNew: "Spara som nytt quiz",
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

  /** The creator's own page, "Mitt konto". */
  account: {
    title: "Mitt konto",
    name: {
      label: "Namn",
      change: "Ändra",
      field: "Ditt namn",
      hint: "Så ser andra vem som har gjort ett quiz du delar.",
      save: "Spara",
      saving: "Sparar …",
      cancel: "Avbryt",
      problems: { missing: "Skriv ditt namn.", long: "Namnet får vara högst 30 tecken." },
      changed: (name: string) => `Nu ser andra dig som ${name}.`,
    },
    password: {
      label: "Lösenord",
      hidden: "••••••••",
      change: "Ändra",
      none: "Du har inget. Du loggar in med Google.",
      current: "Lösenordet du har nu",
      forgot: "Glömt det? ",
      forgotLink: "Logga ut och välj ett nytt",
      next: "Nytt lösenord",
      save: "Spara",
      saving: "Sparar …",
      cancel: "Avbryt",
      problems: { current: "Skriv lösenordet du har nu.", short: "Lösenordet måste vara minst 8 tecken." },
      changed: "Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter.",
      changedDisconnected:
        "Nu gäller ditt nya lösenord. Du har loggats ut på alla andra enheter, och dina AI-assistenter har kopplats från.",
    },
    assistants: {
      label: "AI-assistenter",
      intro: "Låt en AI-assistent läsa och ändra dina quiz.",
      connect: "Anslut",
      show: "Visa",
      count: (count: number) => (count === 1 ? "1 anslutning" : `${count} anslutningar`),
      about: "Claude, ChatGPT och andra AI-assistenter kan skapa, ändra, dela och ta bort dina quiz, och läsa dem som andra har delat.",
      copyStep: "Kopiera adressen till Kohaat:",
      copy: "Kopiera",
      copied: "Kopierad",
      copyFailed: "Det gick inte att kopiera. Markera adressen och kopiera den själv.",
      addStep: "Lägg till adressen i din AI-assistent. Leta i inställningarna efter connector, app eller MCP-server.",
      allowStep: "Logga in på Kohaat när assistenten ber om det, och tryck på Tillåt.",
      close: "Stäng",
      connected: "De här kan läsa och ändra dina quiz, och läsa dem som andra har delat.",
      /** When none of them can change anything. */
      connectedReading: "De här kan läsa dina quiz och dem som andra har delat.",
      onlyReads: "Kan bara läsa. Anslut den igen för att den ska kunna ändra.",
      since: (date: string) => `Ansluten ${date}.`,
      usedToday: "Användes senast i dag.",
      used: (date: string) => `Användes senast ${date}.`,
      unused: "Inte använd än.",
      disconnect: "Koppla från",
      disconnecting: "Kopplar från …",
      disconnected: (name: string, couldChange: boolean) =>
        couldChange ? `${name} kan inte längre läsa eller ändra dina quiz.` : `${name} kan inte längre läsa dina quiz.`,
      more: "Anslut en till",
      unnamed: "Okänd assistent",
    },
    remove: {
      label: "Ta bort kontot",
      intro: "Alla dina quiz tas också bort.",
      button: "Ta bort",
      admin: "Du är administratör. Ditt konto går inte att ta bort.",
      gone: (quizzes: number, shared: number) =>
        quizzes === 0
          ? "Du har inga quiz. Det går inte att ångra."
          : `${quizzes} quiz försvinner med kontot${sharedClause(quizzes, shared)}. Det går inte att ångra.`,
      keep: "Vill du behålla något? Exportera det först från ",
      keepLink: "Mina quiz",
      type: (name: string) => `Skriv ${name} för att ta bort kontot`,
      yes: "Ja, ta bort",
      removing: "Tar bort …",
      cancel: "Avbryt",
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
      const gone = quizzes === 0 ? "Kontot har inga quiz." : `${quizzes} quiz försvinner med kontot${sharedClause(quizzes, shared)}.`;
      return `Ta bort ${fullName}? ${gone} Det går inte att ångra. ${name} kan skapa ett nytt konto, men det blir tomt.`;
    },
    deleted: (fullName: string) => `Kontot ${fullName} har tagits bort.`,
    alone: "Ingen annan har något konto än.",
  },

  /** The page that asks whether an AI assistant may read and change, and what leads to it. */
  connect: {
    title: (name: string) => `Låt ${name} läsa och ändra dina quiz?`,
    can: (name: string) => `${name} kan:`,
    canDo: [
      "läsa dina quiz, med frågor och rätta svar",
      "läsa quiz som andra har delat",
      "skapa, ändra och ta bort dina quiz",
      "dela dina quiz med andra, och sluta dela dem",
    ],
    cannot: (name: string) => `${name} kan inte:`,
    cannotDo: ["ändra quiz som andra har gjort", "starta spel eller ändra ditt konto"],
    /** Where one is sent back to stands between the two halves. */
    back: ["Du skickas tillbaka till ", ". Tillåt bara om det var du som började ansluta därifrån."],
    thisComputer: "ett program på den här datorn",
    loggedInAs: (name: string, email: string) => `Du är inloggad som ${name} (${email}). `,
    switchAccount: "Byt konto",
    allow: "Tillåt",
    allowing: "Tillåter …",
    cancel: "Avbryt",
    later: "Du kan koppla från när du vill, i Mitt konto.",
    login: (name: string) => `Logga in för att ansluta ${name} till Kohaat.`,
    failed: "Det gick inte att ansluta",
    badLink: "Något är fel med länken hit. Börja om från din AI-assistent.",
    toStart: "Till startsidan",
  },

  /** What an AI assistant is told Kohaat can do. */
  mcp: {
    list: {
      title: "Lista quiz",
      description: "Listar dina quiz i Kohaat och dem som andra har delat.",
    },
    read: {
      title: "Läs quiz",
      description: "Läser ett quiz: titel, beskrivning, frågor, svar, vilka svar som är rätt, svarstid och om frågan har en bild.",
      id: "Quizets id, från listan.",
    },
    create: {
      title: "Skapa quiz",
      description: "Skapar ett nytt quiz bland dina. Det är privat tills det delas.",
    },
    update: {
      title: "Ändra quiz",
      description:
        "Ändrar ett av dina quiz. Läs quizet först och skicka med dess version. Det som utelämnas är oförändrat. Skickas frågor med ersätter de alla frågor: ta med även dem som inte ändras. Bilder följer sina frågor. Lägg till eller byt bild med set_picture. För att lägga till, ändra, ta bort eller flytta en enda fråga, använd add_question, update_question, remove_question eller move_question.",
      version: "Versionen från när du läste quizet.",
      previousNumber: "Frågans nummer när du läste quizet, så att bilden följer med. null för en ny fråga.",
    },
    remove: {
      title: "Ta bort quiz",
      description: "Tar bort ett av dina quiz för gott. Det går inte att ångra, så fråga personen innan du gör det.",
    },
    share: {
      title: "Dela quiz",
      description: "Delar ett av dina quiz: alla som skapar quiz kan se, spela och exportera det, och ser vem som har gjort det.",
    },
    unshare: {
      title: "Sluta dela quiz",
      description: "Slutar dela ett av dina quiz, så att det blir privat igen.",
    },
    addQuestion: {
      title: "Lägg till fråga",
      description:
        "Lägger till en fråga i ett av dina quiz, utan att de andra frågorna ändras. Läs quizet först och skicka med dess version; varje ändring ger en ny version.",
      number: "Platsen den nya frågan ska få. Utelämnas den läggs frågan sist.",
    },
    updateQuestion: {
      title: "Ändra fråga",
      description:
        "Ändrar en fråga i ett av dina quiz: text, svar, rätt svar eller svarstid. Det som utelämnas är oförändrat, liksom bilden och de andra frågorna. Skickas svar med ersätter de frågans alla svar. Läs quizet först och skicka med dess version; varje ändring ger en ny version.",
      timeLimit: `Sekunder att svara: ${TIME_LIMITS_SECONDS.join(", ")}.`,
    },
    removeQuestion: {
      title: "Ta bort fråga",
      description:
        "Tar bort en fråga och dess bild ur ett av dina quiz, utan att de andra frågorna ändras. Det går inte att ångra. Läs quizet först och skicka med dess version; varje ändring ger en ny version.",
    },
    moveQuestion: {
      title: "Flytta fråga",
      description:
        "Flyttar en fråga, med sin bild, till en annan plats i ett av dina quiz. Läs quizet först och skicka med dess version; varje ändring ger en ny version.",
      to: "Platsen frågan ska få.",
    },
    picture: {
      title: "Sätt bild",
      description:
        "Sätter en bild på en fråga i ett av dina quiz, hämtad från en webbadress. Har frågan redan en bild byts den ut. Läs quizet först och skicka med dess version; varje ändring ger en ny version.",
      url: "Bildens egen https-adress, inte sidan den visas på. JPEG, PNG, WebP eller GIF, högst 15 MB.",
      tooMany: "För många bilder på kort tid. Vänta några minuter och försök igen.",
      refused: {
        address: "Adressen går inte att hämta från. Den måste börja med https:// och vara öppen på internet.",
        unreachable: "Det gick inte att hämta något från adressen.",
        "too-large": "Bilden är för stor.",
        unreadable: "Det på adressen är inte en bild som går att läsa. Använd JPEG, PNG, WebP eller GIF.",
      },
    },
    questionNumber: "Frågans nummer när du läste quizet.",
    noQuestion: (number: number) => `Quizet har ingen fråga ${number}.`,
    noPlace: (number: number) => `Det finns ingen plats ${number} i quizet.`,
    quizTitle: `Titel, högst ${MAX_TITLE_LENGTH} tecken.`,
    quizDescription: `Beskrivning, högst ${MAX_DESCRIPTION_LENGTH} tecken.`,
    questions: `Frågorna i ordning, högst ${MAX_QUESTIONS}.`,
    question: `Frågetext, högst ${MAX_QUESTION_LENGTH} tecken.`,
    answers: `${MIN_ANSWERS} till ${MAX_ANSWERS} svar, vart och ett högst ${MAX_ANSWER_LENGTH} tecken. Exakt ett är rätt.`,
    timeLimit: `Sekunder att svara: ${TIME_LIMITS_SECONDS.join(", ")}. ${DEFAULT_TIME_LIMIT_SECONDS} om inget anges.`,
    readOnly: "Du får bara läsa dina quiz. Anslut Kohaat igen och tryck på Tillåt, så kan du ändra dem.",
    notYours: "Du kan bara ändra dina egna quiz.",
    changed: "Quizet har ändrats sedan du läste det. Läs det igen innan du ändrar det.",
    onlyOneCorrect: (number: number) => `Fråga ${number} får bara ha ett rätt svar.`,
    noSuchQuestion: (number: number, previous: number) => `Fråga ${number}: det fanns ingen fråga ${previous} i quizet du läste.`,
  },

  errors: {
    "bad-request": "Förfrågan var felaktig.",
    unauthorized: "Du behöver logga in.",
    forbidden: "Du har inte behörighet till det här.",
    "not-found": "Hittades inte.",
    "rate-limited": "För många försök. Vänta några minuter och försök igen.",
    "cannot-delete-self": "Du kan inte ta bort ditt eget konto.",
    "quiz-invalid": "Quizet kunde inte sparas. Kontrollera innehållet.",
    "quiz-changed": "Quizet har ändrats på ett annat ställe.",
    "image-invalid": "Bilden kunde inte läsas.",
    "image-too-large": "Bilden är för stor.",
    "import-invalid": "Filen är inte ett giltigt Kohaat-quiz.",
    "quiz-empty": "Quizet har inga frågor än.",
    "game-not-found": "Det finns inget spel med den koden.",
    "password-wrong": "Fel lösenord. Försök igen.",
    "login-failed": "Fel e-postadress eller lösenord. Brukar du logga in med Google? Gå tillbaka och välj det.",
    "mail-failed": "Det gick inte att skicka mejlet. Försök igen.",
    "too-many-codes": "Vi har redan skickat flera koder. Vänta en timme och försök igen.",
    "code-wrong": "Fel kod. Försök igen.",
    "code-locked": "För många fel. Skicka en ny kod.",
    "code-expired": "Koden gäller inte längre. Skicka en ny kod.",
    "signup-gone": "Koden gäller inte längre. Skicka en ny kod.",
    "reset-gone": "Koden gäller inte längre. Skicka en ny kod.",
    "reset-late": "Det tog för lång tid. Skicka en ny kod.",
    "connect-late": "Det tog för lång tid. Börja om från din AI-assistent.",
    "account-changed": "Något gick fel. Försök igen.",
  } satisfies Record<ApiErrorCode, string>,
};
