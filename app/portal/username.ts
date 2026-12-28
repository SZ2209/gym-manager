export const portalUsernamePattern = /^[a-z0-9][a-z0-9._-]{2,47}$/;

export function clientUsername(firstName: string, lastName: string) {
  const normalize = (part: string) => part.toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, ".");
  const username = `${normalize(firstName)}.${normalize(lastName)}`
    .replace(/\.{2,}/g, ".").replace(/^\.|\.$/g, "").slice(0, 35).replace(/\.$/, "");
  return username.length >= 3 ? username : `klijent${username ? "." + username : ""}`;
}
