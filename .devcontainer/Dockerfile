FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04
ENV MISE_INSTALL_PATH=/usr/local/bin/mise
RUN curl -fsSL https://mise.run | sh
USER vscode
# Shims make mise tools (node, npm, uv, gh) available in non-interactive
# shells too, such as the devcontainers/ci runCmd. Interactive shells also
# activate mise through ~/.bashrc.
ENV PATH="/home/vscode/.local/share/mise/shims:${PATH}"
RUN echo 'eval "$(mise activate bash)"' >> ~/.bashrc
