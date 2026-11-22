import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV } from "./config";

let client = null;
export function plaid() {
  if (!PLAID_CLIENT_ID || !PLAID_SECRET) {
    throw new Error("Plaid isn't set up yet (missing PLAID_CLIENT_ID or PLAID_SECRET in Vercel).");
  }
  if (!PlaidEnvironments[PLAID_ENV]) {
    throw new Error(`PLAID_ENV must be "sandbox" or "production" (it is "${PLAID_ENV}").`);
  }
  if (!client) {
    client = new PlaidApi(
      new Configuration({
        basePath: PlaidEnvironments[PLAID_ENV],
        baseOptions: {
          headers: {
            "PLAID-CLIENT-ID": PLAID_CLIENT_ID,
            "PLAID-SECRET": PLAID_SECRET,
            "Plaid-Version": "2020-09-14",
          },
        },
      })
    );
  }
  return client;
}

// Turns a Plaid error into a short, readable message.
export function plaidMessage(err) {
  const d = err?.response?.data;
  if (d?.error_message) return `${d.error_code}: ${d.error_message}`;
  return err?.message || "Something went wrong talking to Plaid.";
}
