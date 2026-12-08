"use client";

import { useEffect } from "react";

function clearPending(form: HTMLFormElement) {
  delete form.dataset.submitting;
  form.removeAttribute("aria-busy");
  form.querySelectorAll<HTMLElement>("[data-pending]").forEach((button) => {
    delete button.dataset.pending;
    button.removeAttribute("aria-busy");
    button.removeAttribute("aria-disabled");
  });
}

export function FormPendingStates() {
  useEffect(() => {
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || form.dataset.managedPending === "true") return;
      if (form.method.toLowerCase() !== "get" && !form.hasAttribute("action")) return;
      if (form.dataset.submitting === "true") {
        event.preventDefault();
        return;
      }

      form.dataset.submitting = "true";
      form.setAttribute("aria-busy", "true");
      const button = event.submitter;
      if (button instanceof HTMLElement) {
        button.dataset.pending = "true";
        button.setAttribute("aria-busy", "true");
        button.setAttribute("aria-disabled", "true");
      }
      window.setTimeout(() => {
        if (form.isConnected && form.dataset.submitting === "true") clearPending(form);
      }, 60_000);
    };

    const onPageShow = () => document.querySelectorAll<HTMLFormElement>('form[data-submitting="true"]').forEach(clearPending);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return null;
}
