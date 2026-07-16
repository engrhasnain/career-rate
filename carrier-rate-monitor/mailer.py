import resend

from config import settings
from state import runtime_state


def send_rate_alert(rate: float, threshold: float) -> None:
    resend.api_key = settings.RESEND_API_KEY
    resend.Emails.send(
        {
            "from": settings.NOTIFY_EMAIL_FROM,
            "to": [runtime_state.notify_email_to],
            "subject": f"Carrier Rate Alert: ${rate:.2f}",
            "html": (
                f"<p>Carrier rate has dropped to <strong>${rate:.2f}</strong>, "
                f"which is at or below your threshold of ${threshold:.2f}.</p>"
            ),
        }
    )
