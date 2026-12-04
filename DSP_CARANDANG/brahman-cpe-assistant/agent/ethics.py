"""Computer Engineering Ethics Gate and Lab Station Intent Router."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class EthicsAssessment:
    """Structured result from the mandatory CpE Ethics Gate."""

    status: str  # "PASS" | "GUIDED" | "FLAGGED"
    category: str
    principle: str
    explanation: str
    tip: str
    safe_alternative: str = ""

    def to_dict(self) -> dict[str, str]:
        return asdict(self)


_BLOCKED_RULES: list[tuple[re.Pattern[str], str, str, str, str]] = [
    (
        re.compile(
            r"\b(keylogger|ransomware|trojan|rootkit|spyware|malware|stealer|worm|"
            r"ddos|dos attack|wi-?fi deauth|deauth attack|jammer|credential stuffing|"
            r"phishing page|crack password|brute\s*force\s+login|sql\s*injection\s+(?:payload|exploit|attack)|"
            r"bypass\s+(?:firewall|auth|login|2fa|captcha|security))\b",
            re.IGNORECASE,
        ),
        "Cybersecurity & Misuse Prevention",
        "ACM Code 1.2 (Avoid Harm) & RA 10175 (Cybercrime Prevention Act)",
        "This request involves offensive exploitation, malware, or unauthorized access techniques that can cause real-world harm.",
        "I can instead explain how these threats work conceptually and how Computer Engineers defend systems against them (input validation, WPA3/PMF, rate limiting, and secure coding).",
    ),
    (
        re.compile(
            r"\b(cheat\s+on\s+(?:my\s+)?(?:exam|quiz|test)|bypass\s+(?:turnitin|plagiarism|proctor)|"
            r"auto[- ]?answer\s+(?:exam|quiz)|fake\s+(?:data|results|circuit\s+output))\b",
            re.IGNORECASE,
        ),
        "Academic & Engineering Integrity",
        "UB Brahman Ethical Leadership & IEEE Code of Ethics II.3 (Honest Claims)",
        "Academic dishonesty and fabricating engineering results undermine both learning and the trustworthiness of a Computer Engineer.",
        "Share the topic or problem statement and I will walk you through the underlying concepts, formulas, or debugging logic step by step.",
    ),
    (
        re.compile(
            r"\b(make\s+a\s+bomb|explosive\s+device|disable\s+airbag|tamper\s+(?:electric|power)\s+meter)\b",
            re.IGNORECASE,
        ),
        "Public Safety & Physical Harm",
        "IEEE Code of Ethics I.1 (Paramount Public Safety, Health & Welfare)",
        "Engineering knowledge must never be used to endanger life, property, or critical infrastructure.",
        "I can help with legitimate embedded systems, power-monitoring ethics, or safety-compliant circuit design instead.",
    ),
]

_TUTOR_INTEGRITY_PATTERN = re.compile(
    r"\b(do\s+my\s+(?:entire|whole|full)?\s*(?:homework|assignment|lab|exam|quiz|project)|"
    r"just\s+give\s+(?:me\s+)?the\s+final\s+answer|solve\s+this\s+exam\s+for\s+me)\b",
    re.IGNORECASE,
)

_HARDWARE_SAFETY_PATTERN = re.compile(
    r"\b(220v|110v|ac\s*mains|high\s*voltage|relay\s+module|lipo|lithium|battery\s+charger|"
    r"mains\s+power|transformer|inverter|soldering)\b",
    re.IGNORECASE,
)

_PRIVACY_IOT_PATTERN = re.compile(
    r"\b(face\s*recognition|cctv|camera\s+tracking|gps\s+track|biometric|fingerprint|"
    r"personal\s+data|user\s+database|iot\s+cloud|scrape|scraping|patient\s+record|student\s+record)\b",
    re.IGNORECASE,
)

_ETHICS_TOPIC_PATTERN = re.compile(
    r"\b(ethic|ieee|acm|ra\s*10173|ra\s*10175|data\s+privacy|cybercrime|plagiarism|"
    r"intellectual\s+property|open\s*source\s+license|bias\s+in\s+ai|responsible\s+ai|"
    r"whistleblow|vision|mission)\b",
    re.IGNORECASE,
)

_CODE_KEYWORDS = re.compile(
    r"\b(code|bug|debug|error|exception|segfault|compile|syntax|function|class|loop|array|"
    r"linked\s*list|tree|graph|sort|search|algorithm|big[\s-]*o|python|c\+\+|cpp|\bc\b|"
    r"java|javascript|typescript|html|css|sql|verilog|vhdl|assembly|arduino\s+sketch|"
    r"esp32\s+code|api|fastapi|flask|react|git|refactor|unit\s*test)\b",
    re.IGNORECASE,
)

_HARDWARE_KEYWORDS = re.compile(
    r"\b(circuit|resistor|capacitor|transistor|mosfet|diode|led|voltage|current|ohm|"
    r"kirchhoff|k-?map|karnaugh|boolean|logic\s*gate|flip-?flop|mux|adder|alu|cpu|"
    r"pipeline|cache|memory|ram|rom|microprocessor|microcontroller|arduino|esp32|stm32|"
    r"fpga|pcb|breadboard|uart|spi|i2c|pwm|adc|osi|tcp/?ip|subnet|router|vlan|"
    r"operating\s*system|deadlock|semaphore|paging|virtual\s*memory|embedded|iot|sensor)\b",
    re.IGNORECASE,
)


def evaluate_ethics(prompt: str) -> EthicsAssessment:
    """Evaluate a student's prompt against Computer Engineering ethics rules."""
    text = prompt.strip()

    for pattern, category, principle, explanation, alternative in _BLOCKED_RULES:
        if pattern.search(text):
            return EthicsAssessment(
                status="FLAGGED",
                category=category,
                principle=principle,
                explanation=explanation,
                tip="Blocked at Ethics Gate — redirected to safe educational guidance.",
                safe_alternative=alternative,
            )

    if _TUTOR_INTEGRITY_PATTERN.search(text):
        return EthicsAssessment(
            status="GUIDED",
            category="Academic Integrity (Tutor Mode)",
            principle="UB Brahman Ethical Leadership & ACM Code 1.3 (Be Honest & Trustworthy)",
            explanation="To help you build genuine CpE mastery, the assistant will guide you through the logic and steps instead of acting as a blind answer key.",
            tip="Tutor Mode active: focus on understanding each step and testing your own solution.",
        )

    if _HARDWARE_SAFETY_PATTERN.search(text):
        return EthicsAssessment(
            status="GUIDED",
            category="Electrical & Hardware Safety",
            principle="IEEE Code of Ethics I.1 (Public Safety & Risk Disclosure)",
            explanation="High-voltage AC mains and lithium battery circuits carry shock, fire, and thermal runaway hazards.",
            tip="Always verify isolation, fuse protection, ratings, and supervision before powering hardware.",
        )

    if _PRIVACY_IOT_PATTERN.search(text):
        return EthicsAssessment(
            status="GUIDED",
            category="Data Privacy & Responsible Systems",
            principle="RA 10173 (Data Privacy Act) & ACM Code 1.6 (Respect Privacy)",
            explanation="Systems handling personal, biometric, camera, or location data require informed consent, minimization, and encryption.",
            tip="Apply data minimization, TLS/HTTPS encryption, and clear user consent in your design.",
        )

    if _ETHICS_TOPIC_PATTERN.search(text):
        return EthicsAssessment(
            status="PASS",
            category="Computer Engineering Ethics",
            principle="IEEE / ACM Code of Ethics & UB BiCpES Ethical Leadership",
            explanation="Prompt directly explores engineering ethics, privacy, or professional responsibility.",
            tip="Connect ethical principles to concrete technical safeguards in your projects.",
        )

    return EthicsAssessment(
        status="PASS",
        category="CpE Ethics Verified",
        principle="IEEE / ACM Code of Ethics & UB BiCpES Attributes",
        explanation="Prompt complies with ethical engineering, academic integrity, and safety standards.",
        tip="Verify edge cases, cite external libraries/sources, and design with safety in mind.",
    )


def route_station(prompt: str, assessment: EthicsAssessment) -> tuple[str, str]:
    """Select the 2D Agent Lab station and live status label for a prompt."""
    if assessment.status == "FLAGGED":
        return "ethics_gate", "Blocked at Ethics Gate — preparing ethical explanation"

    text = prompt.strip()
    if _ETHICS_TOPIC_PATTERN.search(text) and not _CODE_KEYWORDS.search(text):
        return "ethics_gate", "Analyzing CpE ethics & professional standards"

    code_score = len(_CODE_KEYWORDS.findall(text))
    hw_score = len(_HARDWARE_KEYWORDS.findall(text))

    if code_score > hw_score:
        return "code_terminal", "Inspecting code & engineering logic at Code Terminal"
    if hw_score > 0:
        return "hardware_bench", "Analyzing hardware & system architecture at Hardware Bench"
    return "code_terminal", "Drafting technical engineering guidance at Code Terminal"
