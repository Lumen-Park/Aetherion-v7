FROM python:3.12-slim
WORKDIR /app
COPY deploy/workspace/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && useradd --uid 10001 --create-home asch
COPY api /app/api
COPY core /app/core
COPY domains /app/domains
COPY institution /app/institution
COPY utils/tamper_log.py /app/utils/tamper_log.py
RUN mkdir /data && chown asch:asch /data
USER asch
EXPOSE 8000
CMD ["uvicorn", "api.workspace_app:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers"]
