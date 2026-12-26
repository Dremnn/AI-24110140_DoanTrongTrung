"""
CSP (Constraint Satisfaction Problems):
- Backtracking Search (Australia Map Coloring)
- Forward Checking (Australia Map Coloring)
- AC-3 Arc Consistency (Presets: {A, B, K} và {A, B, C})
"""
import time
from collections import deque

AUS_VARS = ["WA", "NT", "SA", "Q", "NSW", "V", "T"]
AUS_COLORS = ["R", "G", "B"]
AUS_ADJ = {
    "WA": ["NT", "SA"],
    "NT": ["WA", "SA", "Q"],
    "SA": ["WA", "NT", "Q", "NSW", "V"],
    "Q": ["NT", "SA", "NSW"],
    "NSW": ["Q", "SA", "V"],
    "V": ["SA", "NSW"],
    "T": [],
}


def _aus_consistent(var, val, assignment):
    for nb in AUS_ADJ[var]:
        if nb in assignment and assignment[nb] == val:
            return False
    return True


def backtracking_australia():
    """Backtracking Search trên bản đồ Úc: X={WA,NT,SA,Q,NSW,V,T}, D={R,G,B}."""
    t0 = time.time()
    steps = []
    assignment = {}
    domains = {v: list(AUS_COLORS) for v in AUS_VARS}

    def backtrack(idx):
        if idx == len(AUS_VARS):
            return True
        var = AUS_VARS[idx]
        for val in AUS_COLORS:
            if _aus_consistent(var, val, assignment):
                assignment[var] = val
                steps.append({
                    "var": var,
                    "val": val,
                    "status": "assign",
                    "assignment": dict(assignment),
                    "domains": {k: list(v) for k, v in domains.items()},
                    "note": f"Chọn {var} = {val} -> Thỏa ràng buộc (Satisfy)",
                })
                if backtrack(idx + 1):
                    return True
                del assignment[var]
                steps.append({
                    "var": var,
                    "val": val,
                    "status": "backtrack",
                    "assignment": dict(assignment),
                    "domains": {k: list(v) for k, v in domains.items()},
                    "note": f"Quay lui (Backtrack) bỏ {var} = {val}",
                })
            else:
                conflict = next(nb for nb in AUS_ADJ[var] if assignment.get(nb) == val)
                steps.append({
                    "var": var,
                    "val": val,
                    "status": "conflict",
                    "assignment": dict(assignment),
                    "domains": {k: list(v) for k, v in domains.items()},
                    "note": f"Thử {var} = {val} -> Không thỏa ({var} != {conflict})",
                })
        return False

    found = backtrack(0)
    return {
        "mode": "map",
        "algo": "Backtracking",
        "found": found,
        "steps": steps,
        "vars": AUS_VARS,
        "final_assignment": dict(assignment),
        "final_domains": {k: ([assignment[k]] if k in assignment else list(AUS_COLORS)) for k in AUS_VARS},
        "time_ms": round((time.time() - t0) * 1000.0, 2),
    }


def forward_checking_australia():
    """Forward Checking trên bản đồ Úc: tỉa miền giá trị các biến kề ngay khi gán."""
    t0 = time.time()
    steps = []
    assignment = {}
    domains = {v: list(AUS_COLORS) for v in AUS_VARS}

    def fc_search(idx):
        if idx == len(AUS_VARS):
            return True
        var = AUS_VARS[idx]
        for val in list(domains[var]):
            if not _aus_consistent(var, val, assignment):
                continue
            saved_domains = {k: list(v) for k, v in domains.items()}
            assignment[var] = val
            domains[var] = [val]

            wipeout = None
            for nb in AUS_ADJ[var]:
                if nb not in assignment and val in domains[nb]:
                    domains[nb].remove(val)
                    if not domains[nb]:
                        wipeout = nb

            if wipeout is None:
                steps.append({
                    "var": var,
                    "val": val,
                    "status": "assign",
                    "assignment": dict(assignment),
                    "domains": {k: list(v) for k, v in domains.items()},
                    "note": f"Gán {var} = {val} -> Forward Checking OK -> Đi tiếp",
                })
                if fc_search(idx + 1):
                    return True
            else:
                steps.append({
                    "var": var,
                    "val": val,
                    "status": "backtrack",
                    "assignment": dict(assignment),
                    "domains": {k: list(v) for k, v in domains.items()},
                    "note": f"Gán {var} = {val} -> {wipeout} = rỗng -> Backtracking",
                })

            del assignment[var]
            domains.clear()
            domains.update(saved_domains)
        return False

    found = fc_search(0)
    return {
        "mode": "map",
        "algo": "Forward Checking",
        "found": found,
        "steps": steps,
        "vars": AUS_VARS,
        "final_assignment": dict(assignment),
        "final_domains": {k: list(v) for k, v in domains.items()},
        "time_ms": round((time.time() - t0) * 1000.0, 2),
    }


def _check_rel(x, y, rel):
    if rel == "<":
        return x < y
    if rel == ">":
        return x > y
    if rel == "!=":
        return x != y
    return True


def ac3_solve(preset="abk"):
    """
    AC-3 Arc Consistency:
    - preset='abk': X={A,B,K}, D(A)=D(B)={1,2,3}, D(K)={2,3}, C={A<B, B<K, A!=K}
    - preset='abc': X={A,B,C}, D(A)=D(B)=D(C)={1,2,3,4,5}, C={A<B, B<C}
    """
    t0 = time.time()
    if preset == "abc":
        variables = ["A", "B", "C"]
        domains = {"A": [1, 2, 3, 4, 5], "B": [1, 2, 3, 4, 5], "C": [1, 2, 3, 4, 5]}
        arcs_def = [("A", "B", "<"), ("B", "A", ">"), ("B", "C", "<"), ("C", "B", ">")]
        constraints_txt = "A < B, B < C"
    else:
        variables = ["A", "B", "K"]
        domains = {"A": [1, 2, 3], "B": [1, 2, 3], "K": [2, 3]}
        arcs_def = [
            ("A", "B", "<"), ("B", "A", ">"),
            ("B", "K", "<"), ("K", "B", ">"),
            ("A", "K", "!="), ("K", "A", "!="),
        ]
        constraints_txt = "A < B, B < K, A != K"

    rel_map = {(xi, xj): rel for xi, xj, rel in arcs_def}
    neighbors_map = {v: [] for v in variables}
    for xi, xj, _ in arcs_def:
        if xj not in neighbors_map[xi]:
            neighbors_map[xi].append(xj)

    queue = deque((xi, xj) for xi, xj, _ in arcs_def)
    steps = []

    while queue:
        xi, xj = queue.popleft()
        rel = rel_map[(xi, xj)]
        removed = []
        for x in list(domains[xi]):
            if not any(_check_rel(x, y, rel) for y in domains[xj]):
                domains[xi].remove(x)
                removed.append(x)

        if removed:
            for xk in neighbors_map[xi]:
                if xk != xj and (xk, xi) not in queue:
                    queue.append((xk, xi))

        q_str = ", ".join(f"{a}{b}" for a, b in queue) or "Rỗng"
        if removed:
            note = f"Xét cung {xi}{xj} ({xi} {rel} {xj}): Xoá {removed} khỏi D({xi}) -> Q = {{{q_str}}}"
            status = "prune"
        else:
            note = f"Xét cung {xi}{xj} ({xi} {rel} {xj}): Giữ nguyên D({xi}) -> Q = {{{q_str}}}"
            status = "keep"

        steps.append({
            "arc": [xi, xj],
            "removed": removed,
            "status": status,
            "domains": {k: list(v) for k, v in domains.items()},
            "queue": [[a, b] for a, b in queue],
            "note": note,
        })

        if not domains[xi]:
            return {
                "mode": "ac3",
                "algo": "AC-3",
                "preset": preset,
                "constraints": constraints_txt,
                "found": False,
                "vars": variables,
                "steps": steps,
                "final_domains": {k: list(v) for k, v in domains.items()},
                "time_ms": round((time.time() - t0) * 1000.0, 2),
            }

    return {
        "mode": "ac3",
        "algo": "AC-3",
        "preset": preset,
        "constraints": constraints_txt,
        "found": True,
        "vars": variables,
        "steps": steps,
        "final_domains": {k: list(v) for k, v in domains.items()},
        "time_ms": round((time.time() - t0) * 1000.0, 2),
    }
