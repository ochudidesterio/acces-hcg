const LIMITS = {
  name: 120, email: 254, phone: 60, country: 80, type: 60, scope: 60, msg: 5000,
} as const;

type Field = keyof typeof LIMITS;

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return fail("Invalid request.", 400);
  }

  // Honeypot: hidden from people, so only bots fill it. Pretend it worked.
  if (body.website) return Response.json({ ok: true });

  const data = {} as Record<Field, string>;
  for (const key of Object.keys(LIMITS) as Field[]) {
    const raw = body[key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value.length > LIMITS[key]) return fail("One of the fields is too long.", 400);
    // Only the message may span several lines.
    data[key] = key === "msg" ? value : value.replace(/\s+/g, " ");
  }

  if (!data.name) return fail("Please enter your name.", 400);
  if (!EMAIL_RE.test(data.email)) return fail("Please enter a valid email address.", 400);

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CONTACT_FROM_EMAIL;
  const to = process.env.CONTACT_TO_EMAIL || "info@aceshcg.com";
  if (!apiKey || !from) {
    console.error("Contact form: RESEND_API_KEY or CONTACT_FROM_EMAIL is not set");
    return fail("We couldn't send your enquiry.", 503);
  }

  const text = [
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    `Phone / WhatsApp: ${data.phone || "-"}`,
    `Country: ${data.country || "-"}`,
    `Property type: ${data.type || "-"}`,
    `Scope of work: ${data.scope || "-"}`,
    "",
    "Message:",
    data.msg || "-",
  ].join("\n");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        reply_to: data.email,
        subject: `Website enquiry from ${data.name}`,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("Contact form: Resend returned", res.status, await res.text());
      return fail("We couldn't send your enquiry.", 502);
    }
  } catch (err) {
    console.error("Contact form: could not reach Resend", err);
    return fail("We couldn't send your enquiry.", 502);
  }

  return Response.json({ ok: true });
}
