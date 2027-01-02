"use client";

import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="font-heading text-subtle hover:text-primary inline-flex items-center text-xs font-semibold tracking-[0.15em] uppercase pointer-coarse:min-h-11"
      onClick={async () => {
        await signOut();
        router.push("/sign-in");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
