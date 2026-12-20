const { withPodfile } = require('expo/config-plugins');

const INSTALLER = `
def add_swift_package(installer, pod:, product:, url: nil, version: nil, revision: nil, local_path: nil)
  project = installer.pods_project
  kind = local_path ? 'XCLocalSwiftPackageReference' : 'XCRemoteSwiftPackageReference'
  package = project.root_object.package_references.find do |reference|
    reference.isa == kind && (local_path ? reference.relative_path == local_path : reference.repositoryURL == url)
  end
  unless package
    package = project.new(Xcodeproj::Project::Object.const_get(kind))
    if local_path
      package.relative_path = local_path
    else
      package.repositoryURL = url
      package.requirement = if revision
        { 'kind' => 'revision', 'revision' => revision }
      else
        { 'kind' => 'upToNextMinorVersion', 'minimumVersion' => version }
      end
    end
    project.root_object.package_references << package
  end
  target = project.targets.find { |candidate| candidate.name == pod }
  raise "Could not find #{pod} pod target" unless target
  dependency = target.package_product_dependencies.find { |candidate| candidate.product_name == product }
  unless dependency
    dependency = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
    dependency.package = package
    dependency.product_name = product
    target.package_product_dependencies << dependency
  end
  unless target.frameworks_build_phase.files.any? { |build_file| build_file.product_ref == dependency }
    build_file = project.new(Xcodeproj::Project::Object::PBXBuildFile)
    build_file.product_ref = dependency
    target.frameworks_build_phase.files << build_file
  end
  project.save
end
`;

const quote = (value) => `'${value.replaceAll("'", "\\\\'")}'`;

function installCall({ pod, product, url, version, revision, localPath }) {
  const source = localPath
    ? `local_path: ${quote(localPath)}`
    : `url: ${quote(url)}, ${revision ? `revision: ${quote(revision)}` : `version: ${quote(version)}`}`;
  return `    add_swift_package(installer, pod: ${quote(pod)}, product: ${quote(product)}, ${source})`;
}

// Attaches one Swift package product to a CocoaPods target during prebuild. Each module declares
// the package it needs (see defineModulePlugin), so the Podfile only carries what the app's modules ask for.
// The helper itself is added once; each package adds its own call, and re-running prebuild changes nothing.
function withSwiftPackage(config, pkg) {
  return withPodfile(config, (config) => {
    let { contents } = config.modResults;
    const postInstallCall = `    react_native_post_install(\n      installer,\n      config[:reactNativePath],\n      :mac_catalyst_enabled => false,\n      :ccache_enabled => ccache_enabled?(podfile_properties),\n    )`;
    if (!contents.includes(postInstallCall) && !contents.includes('def add_swift_package(')) {
      throw new Error('Could not locate the Omiro Podfile post_install hook.');
    }
    const call = installCall(pkg);
    if (!contents.includes(call)) {
      contents = contents.replace(postInstallCall, `${postInstallCall}\n${call}`);
    }
    if (!contents.includes('def add_swift_package(')) {
      contents = `${contents}\n${INSTALLER}`;
    }
    config.modResults.contents = contents;
    return config;
  });
}

module.exports = { withSwiftPackage };
