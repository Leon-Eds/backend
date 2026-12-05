import dotenv from "dotenv";

dotenv.config();

const PAYSTACK_API_URL = "https://api.paystack.co";
const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY || "";

class PaystackClient {
  private getHeaders() {
    if (!PAYSTACK_SECRET_KEY) {
      throw new Error("PAYSTACK_SECRET_KEY is not configured.");
    }
    return {
      Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
    };
  }

  /**
   * Start a one-off payment on Paystack
   * @param email Customer email
   * @param amount Amount in NGN (will be converted to kobo)
   * @param reference Our unique reference for the payment
   * @param callbackUrl Redirect URL after payment
   * @param metadata Custom metadata
   */
  async initializeCharge(email: string, amount: number, reference: string, callbackUrl: string, metadata: any) {
    try {
      const response = await fetch(`${PAYSTACK_API_URL}/transaction/initialize`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({
          email,
          amount: Math.round(amount * 100),
          currency: "NGN",
          reference,
          callback_url: callbackUrl,
          metadata,
        }),
      });

      const result = (await response.json()) as any;
      if (!response.ok || !result.status) {
        throw new Error(result.message || "Failed to initialize Paystack transaction");
      }

      return { success: true, data: result.data as { authorization_url: string; access_code: string; reference: string } };
    } catch (error: any) {
      console.error("[PaystackClient] Initialize transaction error:", error);
      throw error;
    }
  }

  /**
   * Look up a transaction's outcome on Paystack
   * @param reference Transaction reference
   */
  async verifyTransaction(reference: string) {
    try {
      const response = await fetch(`${PAYSTACK_API_URL}/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: this.getHeaders(),
      });

      const result = (await response.json()) as any;
      if (!response.ok || !result.status) {
        throw new Error(result.message || "Failed to verify Paystack transaction");
      }

      return { success: true, data: result.data as { status: string; amount: number; currency: string; reference: string } };
    } catch (error: any) {
      console.error("[PaystackClient] Verify transaction error:", error);
      throw error;
    }
  }

  /**
   * Disable a subscription on Paystack (Cancel subscription)
   * @param subscriptionCode Paystack subscription code
   * @param emailToken Paystack email token
   */
  async disableSubscription(subscriptionCode: string, emailToken: string) {
    if (!PAYSTACK_SECRET_KEY) {
      throw new Error("PAYSTACK_SECRET_KEY is not configured.");
    }

    try {
      const response = await fetch(`${PAYSTACK_API_URL}/subscription/disable`, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({
          code: subscriptionCode,
          token: emailToken,
        }),
      });

      const result = (await response.json()) as any;
      if (!response.ok || !result.status) {
        throw new Error(result.message || "Failed to disable subscription on Paystack");
      }

      return { success: true, data: result.data };
    } catch (error: any) {
      console.error("[PaystackClient] Disable subscription error:", error);
      throw error;
    }
  }
}

export const paystack = new PaystackClient();
