FROM nginx:1.27-alpine
COPY apps/web /usr/share/nginx/html
COPY infra/nginx.web.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
