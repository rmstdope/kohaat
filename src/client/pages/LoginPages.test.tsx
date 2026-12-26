import { expect, test } from "bun:test";
import { texts } from "../texts";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { ReactElement } from "react";
import { AuthProvider } from "../auth";
import { HomePage } from "./HomePage";
import { LoginView, loginError } from "./LoginPage";
import { PrivacyView } from "./PrivacyPage";

const render = (element: ReactElement) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

test("the login page has one button, a word on accounts and names, and the two links", () => {
  const html = render(<LoginView busy={false} onContinue={() => {}} />);
  expect(text(html)).toBe(
    "|Kohaat|Logga in eller skapa konto|Fortsätt med Google|" +
      "Har du inget konto får du ett när du fortsätter. Andra som skapar quiz ser ditt namn när du delar ett quiz.|" +
      "Så används dina uppgifter|Tillbaka|",
  );
  expect(html).toContain('href="/privacy"');
  expect(html).toContain('href="/"');
  expect(html).not.toContain("disabled");
  expect(html).not.toContain("<input");
});

test("a pressed button says that Google is opening and cannot be pressed again", () => {
  const html = render(<LoginView busy onContinue={() => {}} />);
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Öppnar Google …<\/button>/);
});

test("an error is above the button", () => {
  const html = render(<LoginView busy={false} error="Något" onContinue={() => {}} />);
  expect(text(html)).toContain("|Logga in eller skapa konto|Något|Fortsätt med Google|");
});

test("what went wrong is named by the address Google's return lands on", () => {
  expect(loginError("google")).toBe("Det gick inte att logga in med Google. Försök igen.");
  expect(loginError("rate-limited")).toBe("För många försök. Vänta några minuter och försök igen.");
  expect(loginError(null)).toBeUndefined();
  expect(loginError("toString")).toBeUndefined();
});

test("the start page links to the data page at the very bottom", () => {
  const html = render(
    <AuthProvider>
      <HomePage />
    </AuthProvider>,
  );
  expect(text(html)).toEndWith("|Logga in för att skapa quiz|Så används dina uppgifter|");
});

test("on the way to connecting an assistant, the login page says so", () => {
  const html = render(<LoginView busy={false} connecting="ChatGPT" onContinue={() => {}} />);
  expect(text(html)).toContain("|Logga in eller skapa konto|Logga in för att ansluta ChatGPT till Kohaat.|Fortsätt med Google|");
});

test("the data page says what is kept, and who to write to", () => {
  const html = render(<PrivacyView contactEmail="kontakt@example.com" />);
  expect(text(html)).toBe(
    "|← Till startsidan|Så används dina uppgifter|" +
      "När du spelar|Du behöver inget konto. Namnet du spelar med försvinner när spelet är slut.|" +
      "När du loggar in med Google|Kohaat får ditt namn och din e-postadress. Kohaat får aldrig ditt lösenord och ser inget annat i ditt Google-konto.|" +
      "När du skapar konto med e\u2011post|Kohaat sparar namnet du väljer och din e-postadress. Lösenordet sparas så att ingen kan läsa det. Blir du inte klar med att skapa kontot tas uppgifterna bort efter ett dygn.|" +
      "När du ansluter en AI-assistent|Assistenten läser dina quiz och dem som andra har delat, med namnet på den som har gjort dem. Den kan också skapa, ändra, ta bort och dela dina quiz. När den delar ett quiz ser andra vem som har gjort det, precis som när du delar det själv. Det den läser skickas till företaget bakom den, och där gäller deras regler. Kohaat sparar assistentens namn, vad den får göra, när du anslöt den och när den användes senast, tills du kopplar från den.|" +
      "Vad de används till|Uppgifterna används för att logga in dig, för att skicka koder till dig och för att visa vem som har gjort ett quiz. De lämnas inte vidare, utom till AI-assistenter som läser delade quiz och till tjänsten som skickar våra mejl, som får din e-postadress. En kaka håller dig inloggad i högst 30 dagar.|" +
      "Vem som ser dem|Andra som skapar quiz ser ditt förnamn, eller namnet du har valt, när du delar ett quiz. Det gör också AI-assistenter som de har anslutit. Administratören ser hela ditt namn, eller namnet du har valt, din e-postadress och alla dina quiz.|" +
      "Ta bort dem|Logga in, tryck på ditt namn högst upp och välj Ta bort. Då försvinner kontot och alla dina quiz. Kommer du inte in? Skriv till kontakt@example.com så tas det bort.|",
  );
});

test("without a contact address the way to delete is still there, and nobody is asked to write", () => {
  const html = render(<PrivacyView />);
  expect(text(html)).toEndWith("|Ta bort dem|Logga in, tryck på ditt namn högst upp och välj Ta bort. Då försvinner kontot och alla dina quiz.|");
  expect(html).not.toContain("Skriv till");
});

test("the start page says an account has been deleted, with its quizzes or without", () => {
  expect(texts.home.deleted(true)).toBe("Ditt konto har tagits bort, med alla dina quiz.");
  expect(texts.home.deleted(false)).toBe("Ditt konto har tagits bort.");
});
