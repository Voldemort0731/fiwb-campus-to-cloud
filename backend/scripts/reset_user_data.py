"""
reset_user_data.py - Wipe all user data (vivas, courses, enrollments, materials, chats, metrics)
"""
import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "fiwb.db")

def reset_database():
    if not os.path.exists(DB_PATH):
        print(f"Database not found at {DB_PATH}")
        return

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    tables_to_clear = [
        "chat_messages",
        "chat_threads",
        "viva_results",
        "viva_assessments",
        "enrollments",
        "mind_maps",
        "performance_metrics",
        "document_engagement",
        "materials",
        "courses"
    ]

    print("--- Clearing User Data Tables ---")
    for table in tables_to_clear:
        cursor.execute(f"DELETE FROM {table};")
        print(f"Cleared table: {table}")

    # Reset user state and token counts
    cursor.execute("""
        UPDATE users 
        SET total_slm_tokens = 0,
            total_llm_tokens = 0,
            total_cost_usd = 0.0,
            classroom_synced = 0,
            drive_synced = 0,
            gmail_synced = 0,
            watched_drive_folders = NULL;
    """)
    print("Reset user sync flags and token stats.")

    conn.commit()
    conn.close()
    print("--- Database Reset Complete ---")

if __name__ == "__main__":
    reset_database()
