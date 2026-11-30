export function makeStudentLoginEmail(schoolCode: string, contractNumber: string): string {
  const school = schoolCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
  const contract = contractNumber.trim().toLowerCase();
  if (!school || !/^[a-z0-9][a-z0-9-]{4,39}$/.test(contract)) {
    throw new Error("Code d'école et numéro de contrat requis.");
  }
  return `student.${school}.${contract}@login.conduipro.app`;
}

export function makeInitialStudentPassword(contractNumber: string): string {
  const contract = contractNumber.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{4,39}$/.test(contract)) {
    throw new Error("Numéro de contrat invalide.");
  }
  return `${contract}@${[...contract].reverse().join("")}`;
}
