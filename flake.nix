{
  description = "vsort Tauri dev shell";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        devShells.default = pkgs.mkShell {
          buildInputs = [
            pkgs.pkg-config
            pkgs.webkitgtk_4_1
            pkgs.gtk3
            pkgs.librsvg
            pkgs.libayatana-appindicator
            pkgs.cairo
            pkgs.gdk-pixbuf
            pkgs.glib
            pkgs.openssl
          ];

          shellHook = ''
            export PKG_CONFIG_PATH="${pkgs.webkitgtk_4_1}/lib/pkgconfig:${pkgs.gtk3}/lib/pkgconfig:${pkgs.glib.dev}/lib/pkgconfig:$PKG_CONFIG_PATH"
          '';
        };
      });
}
