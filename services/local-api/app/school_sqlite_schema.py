def ensure_school_fee_parent_keys(conn):
    """Restore composite parent keys required by the school fee ledger."""

    required = {
        "school_records": "uq_school_record_company_id",
        "academic_years": "uq_academic_year_company_id",
        "academic_terms": "uq_academic_term_company_id",
        "school_fee_payments": "uq_school_fee_payment_company_id",
    }

    repaired = []

    for table, index_name in required.items():

        exists = conn.execute(
            "SELECT 1 FROM sqlite_master "
            "WHERE type='table' AND name=?",
            (table,)
        ).fetchone()

        if not exists:
            continue

        valid = False

        for index in conn.execute(
            f'PRAGMA index_list("{table}")'
        ).fetchall():

            if not index[2] or index[4]:
                continue

            columns = [
                row[0] for row in conn.execute(
                    "SELECT name FROM pragma_index_info(?) "
                    "ORDER BY seqno",
                    (index[1],)
                )
            ]

            if columns == ["company_id", "id"]:
                valid = True
                break

        if valid:
            continue

        conn.execute(
            f'CREATE UNIQUE INDEX "{index_name}_repair" '
            f'ON "{table}" (company_id, id)'
        )

        repaired.append(table)

    return repaired
