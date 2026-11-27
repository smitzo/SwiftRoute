def clock(minute):
    return f"{minute // 60:02d}:{minute % 60:02d}"


def driver_note(facts):
    parts = []
    ordered = {"entrance": 0, "receiver": 1, "call_availability": 2, "contact_preference": 3}
    for fact in sorted(facts, key=lambda f: ordered.get(f.kind, 99)):
        if fact.state != "confirmed":
            continue
        value = fact.value
        label = value.get("label", "").strip()
        start, end = value.get("start_minute"), value.get("end_minute")
        if fact.kind == "entrance":
            parts.append(label)
        elif fact.kind == "receiver":
            receiver = value.get("receiver") or label
            condition = value.get("condition")
            parts.append(f"{receiver} may receive" + (f" — {condition}" if condition else ""))
        elif fact.kind == "call_availability":
            mode = value.get("mode")
            if mode == "unavailable_before" and end is not None:
                parts.append(f"No calls before {clock(end)}")
            elif mode == "unavailable_after" and start is not None:
                parts.append(f"No calls after {clock(start)}")
            elif mode == "available_before" and end is not None:
                parts.append(f"Calls before {clock(end)}")
            elif mode == "available_after" and start is not None:
                parts.append(f"Calls after {clock(start)}")
            elif (
                mode in {"unavailable_between", "available_between"}
                and start is not None
                and end is not None
            ):
                prefix = "No calls" if mode == "unavailable_between" else "Calls"
                parts.append(f"{prefix} {clock(start)}–{clock(end)}")
            else:
                parts.append(label)
        elif fact.kind == "contact_preference":
            parts.append(label)
    return " · ".join(p for p in parts if p)
