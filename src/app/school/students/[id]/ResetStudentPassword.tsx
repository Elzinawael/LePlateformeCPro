"use client";

import { useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";

type Credentials = {
  schoolCode: string;
  contractNumber: string;
  password: string;
};

type ResetResult = {
  student: { id: string; firstName: string; lastName: string; contractNumber: string };
  credentials: Credentials;
  auditLogged?: boolean;
};

export default function ResetStudentPassword({
  studentId,
  studentName,
}: {
  studentId: string;
  studentName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<ResetResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function resetPassword() {
    const confirmation = window.confirm(
      `Réinitialiser le mot de passe de ${studentName} ? Son ancien mot de passe ne sera plus valable et il devra choisir un nouveau mot de passe à sa prochaine connexion.`,
    );
    if (!confirmation) return;

    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    setCopied(false);
    try {
      const response = await fetch(
        `/api/school/students/${encodeURIComponent(studentId)}/reset-password`,
        {
          method: "POST",
          headers: { "X-Requested-With": "ConduiPRO" },
          cache: "no-store",
        },
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.message ?? "La réinitialisation a échoué.");
      }
      setResult(payload as ResetResult);
      setNotice(
        payload.auditLogged === false
          ? `${payload.message ?? "Le mot de passe a été réinitialisé."} Attention : l'événement n'a pas pu être inscrit dans le journal d'audit. Signalez-le à l'administrateur de la plateforme.`
          : payload.message ?? "Le mot de passe a été réinitialisé.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCredentials() {
    if (!result) return;
    const text = [
      "ConduiPRO — Accès élève",
      `Élève : ${result.student.firstName} ${result.student.lastName}`,
      `Code école : ${result.credentials.schoolCode}`,
      `Numéro de contrat : ${result.credentials.contractNumber}`,
      `Mot de passe temporaire : ${result.credentials.password}`,
      "Le mot de passe doit être changé dès la prochaine connexion.",
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setError("");
    } catch {
      setError("La copie automatique n'est pas disponible. Sélectionnez le mot de passe affiché pour le copier manuellement.");
    }
  }

  return <>
    <div className="reset-student-access">
      <div>
        <strong>Réinitialiser le mot de passe</strong>
        <p>Générez un nouvel accès temporaire. L&apos;élève devra choisir son propre mot de passe à sa prochaine connexion.</p>
      </div>
      <button
        type="button"
        className="primary-button"
        onClick={resetPassword}
        disabled={busy}
      >
        <RefreshCw size={15} />
        {busy ? "Réinitialisation…" : "Réinitialiser l'accès"}
      </button>
    </div>

    {error && <p className="login-error" role="alert">{error}</p>}

    {result && <div className="created-credentials" role="status" aria-live="polite">
      <div><Check size={17} /><strong>Nouvel accès temporaire généré</strong></div>
      <p>{notice} Copiez ces informations et transmettez-les à l&apos;élève par un canal sécurisé. Le mot de passe ne sera pas conservé dans le dossier.</p>
      <dl>
        <dt>Code école</dt><dd>{result.credentials.schoolCode}</dd>
        <dt>Numéro de contrat</dt><dd>{result.credentials.contractNumber}</dd>
        <dt>Mot de passe temporaire</dt><dd><code>{result.credentials.password}</code></dd>
      </dl>
      <button type="button" className="primary-button" onClick={copyCredentials}>
        <Copy size={15} />
        {copied ? "Identifiants copiés" : "Copier les identifiants"}
      </button>
    </div>}
  </>;
}
