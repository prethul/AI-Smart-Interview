import { create } from "zustand";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
export type Row = Record<string, any>;
export const useAlert = create<{
  message: string;
  set: (message: string) => void;
}>((set) => ({ message: "", set: (message) => set({ message }) }));
export function error(e: unknown) {
  useAlert
    .getState()
    .set(e instanceof Error ? e.message : "Connection interrupted. Try again.");
}
export async function action(
  path: string,
  data?: unknown,
  method = "POST",
  next?: string,
) {
  try {
    const r = await api(path, method, data);
    if (next) location.assign(next);
    return r;
  } catch (e) {
    error(e);
  }
}
export function useData(path: string, interval?: number) {
  return useQuery({
    queryKey: [path],
    queryFn: () => api(path),
    enabled: !!path,
    refetchInterval: interval || false,
    retry: 1,
  });
}
export const levels = [
  "Student",
  "Fresher",
  "Entry Level",
  "Junior",
  "Mid Level",
  "Senior",
];
export const languages = ["English", "Bangla", "Banglish"];
export const roles =
  "Frontend Developer|Backend Developer|Full Stack Developer|Python Developer|Java Developer|React Developer|AI Engineer|Machine Learning Engineer|Data Analyst|Data Scientist|IT Support Engineer|Network Engineer|SQA Engineer|DevOps Engineer|UI/UX Designer|Digital Marketer|HR Executive|Business Analyst".split(
    "|",
  );
export function date(s: string) {
  return new Date(s).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
}
export function band(n: number) {
  return n >= 90
    ? "Excellent"
    : n >= 80
      ? "Very Good"
      : n >= 70
        ? "Good"
        : n >= 60
          ? "Developing"
          : "Needs Practice";
}
export const title = (s: string) =>
  s.replaceAll(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const interview = (id: string) => "/dashboard/interview/" + id;
export const report = (id: string) => "/dashboard/results/" + id;
