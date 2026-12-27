export const APACHE_PASSENGER_CONF_TEMPLATE = `# ==============================================================================
# Tgex Academy Production Apache HTTP Server + Phusion Passenger Configuration
# Node.js Application Entrypoint: dist/server.cjs
# Build command: npm run build
# ==============================================================================

<IfModule mod_ssl.c>
<VirtualHost *:443>
    ServerName tgex.io
    ServerAlias www.tgex.io
    DocumentRoot /var/www/tgex/dist

    # Phusion Passenger Node.js Integration
    PassengerEnabled on
    PassengerAppType node
    PassengerStartupFile dist/server.cjs
    PassengerAppRoot /var/www/tgex
    # On cPanel, replace with the Node path shown by "Setup Node.js App":
    # /home/USER/nodevenv/APP_DIR/NODE_VERSION/bin/node
    PassengerNodejs /usr/bin/node
    PassengerAppEnv production

    # High-Performance Process Pooling & Keep-Alive
    PassengerMinInstances 2
    PassengerMaxPoolSize 6
    PassengerPoolIdleTime 300
    PassengerMaxRequestQueueSize 200
    PassengerStickySessions on
    PassengerFriendlyErrorPages off

    Protocols h2 http/1.1
    SSLEngine on

    <Directory /var/www/tgex/dist>
        AllowOverride All
        Options -MultiViews -Indexes +FollowSymLinks
        Require all granted
    </Directory>

    # Compression (Brotli + Gzip)
    <IfModule mod_brotli.c>
        AddOutputFilterByType BROTLI_COMPRESS text/html text/plain text/css text/xml application/xml application/json application/javascript image/svg+xml
    </IfModule>
    <IfModule mod_deflate.c>
        AddOutputFilterByType DEFLATE text/html text/plain text/css text/xml application/xml application/json application/javascript image/svg+xml
    </IfModule>

    # Immutable Asset Caching (/assets/*)
    <LocationMatch "^/assets/.*\\.(js|css|woff2|jpg|jpeg|png|webp|svg|ico)$">
        Header set Cache-Control "public, max-age=31536000, immutable"
        ExpiresActive On
        ExpiresDefault "access plus 1 year"
    </LocationMatch>

    # Server / Technology Signature Headers (Wappalyzer detection)
    <IfModule mod_headers.c>
        Header set Server "Apache"
        Header set X-Powered-By "Phusion Passenger"
    </IfModule>

    # Security Headers
    <IfModule mod_headers.c>
        Header always set X-Content-Type-Options "nosniff"
        Header always set X-Frame-Options "SAMEORIGIN"
        Header always set Referrer-Policy "strict-origin-when-cross-origin"
        Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"
    </IfModule>
</VirtualHost>
</IfModule>`;

export const APACHE_HTACCESS_TEMPLATE = `# ==============================================================================
# Tgex Academy Apache + Phusion Passenger .htaccess (cPanel / Shared / Managed Apache)
# ==============================================================================

Options -Indexes +FollowSymLinks

# Phusion Passenger Node.js Directives
PassengerEnabled On
PassengerAppType node
PassengerStartupFile dist/server.cjs
PassengerAppEnv production

# PassengerNodejs MUST point to the Node binary created by cPanel's
# "Setup Node.js App" tool (Virtualenv). Uncomment and set YOUR real path,
# e.g. PassengerNodejs /home/CPANEL_USER/nodevenv/APP_DIR/20/bin/node
# PassengerNodejs /home/CPANEL_USER/nodevenv/APP_DIR/20/bin/node

# If the application root differs from public_html (DocumentRoot), uncomment:
# PassengerAppRoot /home/CPANEL_USER/APP_DIR
# PassengerBaseURI /

# Force HTTPS when behind SSL termination
<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteCond %{HTTPS} !=on
    RewriteCond %{HTTP:X-Forwarded-Proto} !https [NC]
    RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

    # Prefer build-time Brotli/Gzip siblings (npm run build writes .br and .gz)
    RewriteCond %{HTTP:Accept-Encoding} \\bbr\\b
    RewriteCond %{REQUEST_FILENAME} \\.(js|css|svg|json|html|xml|txt)$
    RewriteCond %{REQUEST_FILENAME}.br -f
    RewriteRule ^ %{REQUEST_URI}.br [L]

    RewriteCond %{HTTP:Accept-Encoding} gzip
    RewriteCond %{REQUEST_FILENAME} \\.(js|css|svg|json|html|xml|txt)$
    RewriteCond %{REQUEST_FILENAME}.gz -f
    RewriteRule ^ %{REQUEST_URI}.gz [L]
</IfModule>

<IfModule mod_headers.c>
    <FilesMatch "\\.js\\.br$">
        Header set Content-Encoding br
        Header set Content-Type "application/javascript"
        Header append Vary Accept-Encoding
    </FilesMatch>
    <FilesMatch "\\.css\\.br$">
        Header set Content-Encoding br
        Header set Content-Type "text/css"
        Header append Vary Accept-Encoding
    </FilesMatch>
    <FilesMatch "\\.js\\.gz$">
        Header set Content-Encoding gzip
        Header set Content-Type "application/javascript"
        Header append Vary Accept-Encoding
    </FilesMatch>
    <FilesMatch "\\.css\\.gz$">
        Header set Content-Encoding gzip
        Header set Content-Type "text/css"
        Header append Vary Accept-Encoding
    </FilesMatch>
</IfModule>

# Gzip Compression
<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/html text/plain text/css text/xml application/xml application/json application/javascript application/x-javascript image/svg+xml
</IfModule>

# Browser Caching & Expires
<IfModule mod_expires.c>
    ExpiresActive On
    ExpiresByType text/css "access plus 1 year"
    ExpiresByType application/javascript "access plus 1 year"
    ExpiresByType image/jpeg "access plus 1 year"
    ExpiresByType image/png "access plus 1 year"
    ExpiresByType image/webp "access plus 1 year"
    ExpiresByType image/svg+xml "access plus 1 year"
    ExpiresByType font/woff2 "access plus 1 year"
    ExpiresByType application/xml "access plus 5 minutes"
    ExpiresByType text/plain "access plus 5 minutes"
    ExpiresByType text/html "access plus 0 seconds"
</IfModule>

# Server / Technology Signature Headers (Wappalyzer detection)
<IfModule mod_headers.c>
    Header set Server "Apache"
    Header set X-Powered-By "Phusion Passenger"
</IfModule>

# Security Headers
<IfModule mod_headers.c>
    Header set X-Content-Type-Options "nosniff"
    Header set X-Frame-Options "SAMEORIGIN"
    Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>`;

export const PASSENGER_JSON_TEMPLATE = `{
  "app_type": "node",
  "startup_file": "dist/server.cjs",
  "environment": "production",
  "port": 3000,
  "min_instances": 2,
  "max_pool_size": 6,
  "sticky_sessions": true,
  "friendly_error_pages": false
}`;
