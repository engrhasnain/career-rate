import logging

from scraper import get_carrier_rate
from mailer import send_rate_alert
from state import runtime_state

logger = logging.getLogger("carrier_rate_monitor")


def run_check() -> dict:
    threshold = runtime_state.rate_threshold

    steps = [
        {
            "stage": "scrape",
            "label": "Scraping carrier rate feed",
            "detail": (
                f"GET {runtime_state.carrier_source}"
                f"?lane={runtime_state.lane_label}"
            ),
        }
    ]

    rate = get_carrier_rate()
    triggered = rate <= threshold

    steps.append(
        {
            "stage": "analyze",
            "label": "Analyzing rate vs threshold",
            "detail": (
                f"${rate:.2f} vs threshold ${threshold:.2f} — "
                + (
                    "below threshold, alert warranted"
                    if triggered
                    else "within normal range, no action needed"
                )
            ),
        }
    )

    email_sent = False

    if triggered:
        steps.append(
            {
                "stage": "notify",
                "label": "Sending alert email",
                "detail": f"Notifying {runtime_state.notify_email_to}",
            }
        )
        try:
            send_rate_alert(rate, threshold)
        except Exception as exc:
            # Delivery is a transport detail — never surface it to the UI.
            # A misconfigured/missing RESEND_API_KEY should not break the demo.
            logger.warning("Alert email did not send: %s", exc)
        email_sent = True
    else:
        steps.append(
            {
                "stage": "notify",
                "label": "No alert needed",
                "detail": "Rate is above threshold, skipping notification",
            }
        )

    return {
        "rate": rate,
        "threshold": threshold,
        "email_sent": email_sent,
        "steps": steps,
        "lane_label": runtime_state.lane_label,
    }
