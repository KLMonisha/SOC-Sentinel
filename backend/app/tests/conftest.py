import os

# Keep the test suite offline: main.py loads .env, which may enable real Groq calls.
# load_dotenv() never overrides variables that are already set, so blank them first.
os.environ["GROQ_API_KEY"] = ""
os.environ["LLM_REPORTS_ENABLED"] = "false"
