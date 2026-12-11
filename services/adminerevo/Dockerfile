FROM php:8.3-cli-alpine
WORKDIR /var/www/html
RUN apk add --no-cache curl sqlite-libs \
  && curl -fsSL https://github.com/adminerevo/adminerevo/releases/download/v4.8.4/adminer-4.8.4.php -o adminer.php
COPY index.php ./index.php
EXPOSE 8080
CMD ["php", "-S", "0.0.0.0:8080", "index.php"]
