import { serve } from "@hono/node-server";
import { Hono } from "hono";
import Stripe from "stripe";
import * as z from "zod";

const secretKey = process.env.STRIPE_SECRET_KEY;
const priceId = process.env.STRIPE_PRICE_ID;
const port = Number(process.env.PORT ?? 3000);
const baseUrl = `http://localhost:${port}`;

if (!secretKey) {
  throw new Error("STRIPE_SECRET_KEY is not set");
}
if (!priceId) {
  throw new Error("STRIPE_PRICE_ID is not set");
}

const stripe = new Stripe(secretKey);

const CheckoutSessionBody = z.object({
  userId: z.string().min(1),
});

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));

app.post("/checkout-sessions", async (c) => {
  let body: unknown;

  try {
    body = await c.req.json();
  } catch {
    return c.json(
      {
        error: {
          code: "invalid_json",
          message: "Request body must be valid JSON",
        },
      },
      400,
    );
  }

  const parsedBody = CheckoutSessionBody.safeParse(body);

  if (!parsedBody.success) {
    return c.json(
      {
        error: {
          code: "invalid_body",
          message: "Request body failed validation",
          details: z.flattenError(parsedBody.error),
        },
      },
      400,
    );
  }

  const userId = parsedBody.data.userId;

  try {
    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: "subscription",
      success_url: `${baseUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/cancel`,
      client_reference_id: userId,
    });

    if (!session.url) throw new Error("Stripe returned a session without url");

    return c.json({ url: session.url });
  } catch (e) {
    if (e instanceof stripe.errors.StripeError) {
      console.error(e.type, e.code, e.statusCode, e.requestId, e.message);
      return c.json(
        {
          error: {
            code: "checkout_failed",
            message: "Could not create a checkout session",
          },
        },
        502,
      );
    }

    throw e;
  }
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`listening on http://localhost:${info.port}`);
});
