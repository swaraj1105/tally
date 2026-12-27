FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir .
ENV PORT=8000
EXPOSE 8000
# Needs TALLY_SECRET and DATABASE_URL in the environment.
CMD ["sh", "-c", "uvicorn --factory tally.app:create_app --host 0.0.0.0 --port ${PORT}"]
