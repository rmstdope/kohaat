import { afterEach, beforeEach, expect, test } from "bun:test";
import { lastGameSettings } from "./gameSettings";

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const stored = new Map<string, string>();

const useStorage = (storage: unknown) =>
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });

beforeEach(() => {
  stored.clear();
  useStorage({
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

test("a creator who has never chosen gets classic and no shuffling", () => {
  expect(lastGameSettings.get()).toEqual({ theme: "classic", shuffleAnswers: false });
});

test("the last choices are remembered", () => {
  lastGameSettings.set({ theme: "neon", shuffleAnswers: true });
  expect(lastGameSettings.get()).toEqual({ theme: "neon", shuffleAnswers: true });
  lastGameSettings.set({ theme: "classic", shuffleAnswers: false });
  expect(lastGameSettings.get()).toEqual({ theme: "classic", shuffleAnswers: false });
});

test("a theme remembered before there were other settings still counts", () => {
  stored.set("kohaat:theme", "neon");
  expect(lastGameSettings.get()).toEqual({ theme: "neon", shuffleAnswers: false });
});

test("without storage the defaults apply and remembering is skipped", () => {
  const refuse = () => {
    throw new Error("denied");
  };
  useStorage({ getItem: refuse, setItem: refuse });
  expect(() => lastGameSettings.set({ theme: "neon", shuffleAnswers: true })).not.toThrow();
  expect(lastGameSettings.get()).toEqual({ theme: "classic", shuffleAnswers: false });
});
