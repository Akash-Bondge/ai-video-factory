import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in · AI Video Factory" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold">AI Video Factory</h1>
        <p className="mt-1 text-sm text-zinc-500">Log in to continue.</p>
        <LoginForm />
      </div>
    </main>
  );
}
