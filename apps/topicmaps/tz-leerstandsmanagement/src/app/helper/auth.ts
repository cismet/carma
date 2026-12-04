export const decodeJwtPayload = (
  jwt: string
): Record<string, unknown> | null => {
  try {
    const base64Url = jwt.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
};

export const getUserFromJWT = (jwt: string): string | null => {
  const payload = decodeJwtPayload(jwt);
  const user = payload?.preferred_username ?? payload?.sub;
  return typeof user === "string" && user ? user : null;
};
