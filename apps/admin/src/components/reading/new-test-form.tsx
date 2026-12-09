"use client";

import { TestDetailsForm } from "./test-details-form";

/** The "New test" card's form: creates a draft and opens it in the builder. */
export function NewTestForm({ module, forMock = false }: { module: "reading" | "listening"; forMock?: boolean }) {
  return <TestDetailsForm module={module} forMock={forMock} />;
}
