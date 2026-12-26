"""Validate every notebook under databricks/ (nbformat v4 JSON + Python AST syntax)."""

from __future__ import annotations

import ast
import json
import sys
from pathlib import Path

DATABRICKS_DIR = Path(__file__).resolve().parent


def main() -> None:
    notebooks = sorted(DATABRICKS_DIR.glob("*.ipynb"))
    if not notebooks:
        raise SystemExit("No .ipynb notebooks found in databricks/.")

    total_code_cells = 0
    for path in notebooks:
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("nbformat") != 4:
            raise SystemExit(f"{path.name}: expected nbformat 4, got {data.get('nbformat')}")
        cells = data.get("cells", [])
        if not cells:
            raise SystemExit(f"{path.name}: notebook has no cells.")

        code_count = 0
        for idx, cell in enumerate(cells):
            if cell.get("cell_type") != "code":
                continue
            source = "".join(cell.get("source", []))
            if not source.strip():
                continue
            # Ignore Jupyter magic lines (%pip, etc.) when checking Python AST syntax.
            cleaned = "\n".join(
                line for line in source.splitlines() if not line.lstrip().startswith("%")
            )
            try:
                ast.parse(cleaned, filename=f"{path.name}[cell {idx}]")
            except SyntaxError as exc:
                raise SystemExit(f"Syntax error in {path.name} cell {idx}: {exc}") from exc
            code_count += 1
            total_code_cells += 1

        print(f"[OK] {path.name} ({len(cells)} cells, {code_count} Python code cells)")

    print(f"Validated {len(notebooks)} notebooks ({total_code_cells} code cells).")


if __name__ == "__main__":
    main()
