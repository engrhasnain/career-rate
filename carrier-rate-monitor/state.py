from config import settings


class RuntimeState:
    """
    In-memory runtime settings, editable from the dashboard without
    touching .env or restarting the server. Resets on server restart.
    """

    def __init__(self):
        self.rate_threshold = settings.RATE_THRESHOLD
        self.notify_email_to = settings.NOTIFY_EMAIL_TO
        self.lane_label = "Los Angeles, CA -> Chicago, IL"
        self.carrier_source = "https://carrier-portal.example.com/api/spot-rate"

    def as_dict(self) -> dict:
        return {
            "rate_threshold": self.rate_threshold,
            "notify_email_to": self.notify_email_to,
            "lane_label": self.lane_label,
            "carrier_source": self.carrier_source,
        }


runtime_state = RuntimeState()
