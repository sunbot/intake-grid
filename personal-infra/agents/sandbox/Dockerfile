# Build from agents/: docker build -t agent-sandbox:local -f sandbox/Dockerfile .
# Agent sandbox: one container per job. Non-root, no host home directory, only the job's own clone mounted at /work.
# Tools match what Intake Grid's checks need; add others per repo rather than making this image large.
FROM node:22-bookworm-slim

ARG DOTNET_CHANNEL=10.0

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git jq ripgrep \
 && rm -rf /var/lib/apt/lists/*

# GitHub CLI from GitHub's apt repository.
RUN curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /usr/share/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*

# .NET SDK, installed for all users (Intake Grid's backend). Remove these lines for repos that don't need it.
RUN curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh \
 && bash /tmp/dotnet-install.sh --channel "$DOTNET_CHANNEL" --install-dir /usr/share/dotnet \
 && ln -s /usr/share/dotnet/dotnet /usr/local/bin/dotnet \
 && rm /tmp/dotnet-install.sh

# Claude Code CLI.
RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force

# Non-root user with the agent permission rules preinstalled.
RUN useradd --create-home --uid 10001 agent
COPY --chown=agent:agent policies/claude-settings.json /home/agent/.claude/settings.json
USER agent
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /work
ENTRYPOINT ["/bin/bash", "-lc"]
CMD ["echo 'agent sandbox ready'; git -C /work status --short --branch || true"]
