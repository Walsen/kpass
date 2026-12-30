FROM mcr.microsoft.com/devcontainers/base:ubuntu-24.04
ENV MISE_INSTALL_PATH=/usr/local/bin/mise
RUN curl -fsSL https://mise.run | sh
USER vscode
RUN echo 'eval "$(mise activate bash)"' >> ~/.bashrc
