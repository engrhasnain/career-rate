import random


def get_carrier_rate() -> float:
    """
    Simulated scrape of the carrier's live rate feed for the MVP demo.
    Fluctuates around a base rate and occasionally dips to/below the
    alert threshold, mimicking real market movement.
    Later: replace with real scraping (requests/BeautifulSoup or Playwright)
    against the actual carrier website — same return type (float).
    """
    base = 1350.0
    noise = random.uniform(-90.0, 60.0)
    return round(max(base + noise, 1150.0), 2)
