FROM docker.io/nginx:stable-alpine
COPY dist/apps/mettmann/rainhazardmap/ /usr/share/nginx/html/
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
