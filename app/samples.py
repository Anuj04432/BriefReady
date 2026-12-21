"""Curated realistic client request samples for instant testing."""

from app.schemas import SampleRequest


SAMPLE_REQUESTS: list[SampleRequest] = [
    SampleRequest(
        id="bakery-website",
        label="Bakery Website",
        tag="Very Vague",
        text=(
            "Hi, we need a modern website for our bakery quickly. "
            "Nothing too complicated, just clean and easy for customers. "
            "Let me know when you can start!"
        ),
    ),
    SampleRequest(
        id="booking-app",
        label="Booking App",
        tag="Rushed Scope",
        text=(
            "Need a simple booking app ASAP, similar to Calendly, budget friendly. "
            "Needs user login and notifications."
        ),
    ),
    SampleRequest(
        id="site-redesign",
        label="Site Redesign",
        tag="Incomplete",
        text=(
            "Make our current site look cleaner and mobile friendly by next month. "
            "Keep our existing blog if possible."
        ),
    ),
    SampleRequest(
        id="detailed-clinic",
        label="Dental Clinic Spec",
        tag="Well-Defined",
        text=(
            "Build a 5-page marketing website (Home, Services, Pricing, About, Contact) for Apex Dental. "
            "Include a contact form, online appointment request form, and Google Maps embed. "
            "We will supply all copy, logo files, and clinic photos by Jan 5. "
            "Target launch date is January 20, 2027. "
            "Budget is $1,800, hosted on Vercel using Next.js. "
            "Done means mobile-tested across Chrome and Safari and signed off on staging before DNS cutover."
        ),
    ),
]
