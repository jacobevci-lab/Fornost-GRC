#!/usr/bin/env bash
set -euo pipefail

# Extract complete signed Debian package payloads, licences and inventory.
# Slim build images may exclude documentation during upgrades; their installed
# files are therefore not a reliable source for a complete package payload.
destination="${1:?Provide an empty runtime-library output directory}"
[[ "${destination}" == /* && "${destination}" != / && ! -e "${destination}" ]] || {
  echo "Runtime-library destination must be a new absolute directory." >&2
  exit 64
}
# Distroless can lag Debian's security publication. Carry the matching loader,
# libc, support libraries and truthful inventory together.
dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libc6)" ge '2.41-12+deb13u6' || {
  echo "Debian glibc security update 2.41-12+deb13u6 or later is required." >&2
  exit 65
}
download_dir="$(mktemp -d)"
trap 'rm -rf "${download_dir}"' EXIT
mkdir -p "${destination}/var/lib/dpkg/status.d"
for package in libc6 libgcc-s1 libstdc++6 libgomp1 gcc-14-base; do
  [[ "$(dpkg-query -W -f='${Status}' "${package}")" == 'install ok installed' ]]
  binary_package="$(dpkg-query -W -f='${binary:Package}' "${package}")"
  package_version="$(dpkg-query -W -f='${Version}' "${package}")"
  # apt verifies the archive against the signed stable/security index. Pin the
  # exact installed version; never substitute a newer package silently.
  (cd "${download_dir}" && apt-get download "${binary_package}=${package_version}")
  archives=("${download_dir}"/*.deb)
  [[ "${#archives[@]}" -eq 1 && -f "${archives[0]}" ]]
  [[ "$(dpkg-deb --field "${archives[0]}" Version)" == "${package_version}" ]]
  dpkg-deb --extract "${archives[0]}" "${destination}"
  dpkg-deb --control "${archives[0]}" "${download_dir}/control"
  dpkg-query --status "${package}" > "${destination}/var/lib/dpkg/status.d/${package}"
  cp "${download_dir}/control/md5sums" "${destination}/var/lib/dpkg/status.d/${package}.md5sums"
  if [[ "$package" == libc6 ]]; then
    # Derive the smoke-test inventory from the authenticated archive payload.
    (cd "$destination" && cut -c35- "$download_dir/control/md5sums" | tr '\n' '\0' | xargs -0 -r sha256sum) > "$destination/var/lib/libc6.sha256"
    test -s "$destination/var/lib/libc6.sha256"
  fi
  rm -rf "${archives[0]}" "${download_dir}/control"
done
