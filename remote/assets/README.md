Hysteria app/v2.13.0

Official upstream: https://github.com/HyNetworks/hysteria

Bundled Linux amd64 asset: https://github.com/HyNetworks/hysteria/releases/download/app/v2.13.0/hysteria-linux-amd64

SHA256: 907ba8c9693edb104b20582681fb7dc15639d5b64a9cbb616a7b539190a86691

The installer verifies the artifact before sending it through verified SSH. Ubuntu verifies it again before execution. Architectures without a bundled asset use the pinned upstream download and architecture-specific checksum in provision.py.

The SSH payload uses gzip-base64: the 23,924,898-byte executable becomes a 9,039,995-byte compressed payload before Base64 encoding. Ubuntu bounds decompression to 100 MiB and checks the original executable SHA256 after decompression.

Upstream license is included as HYSTERIA-LICENSE.txt.
