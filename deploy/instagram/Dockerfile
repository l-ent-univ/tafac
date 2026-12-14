# The bureaux des étudiants' Instagram posts (docs/BDE.md, « Instagram
# posts »): fetch.py and what it needs, installed once, when the image is
# built (`docker compose --profile instagram up -d --build`), never as it
# starts.
#
# The base image and the packages (requirements.txt) are pinned to exact
# releases, as the server's image is (../../Dockerfile).
FROM python:3.13.18-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
COPY requirements.txt /requirements.txt
RUN pip install --no-cache-dir --root-user-action=ignore -r /requirements.txt
# uid 1000, the server's own (../../Dockerfile): both write the posts'
# volume (the server, the accounts to fetch at once: wanted/). Its folder is
# made here with that owner, so a new volume mounted on it is theirs.
RUN mkdir -p /data/instagram /session \
    && chown 1000:1000 /data/instagram /session
COPY fetch.py /fetch.py
USER 1000:1000
CMD ["python", "/fetch.py"]
