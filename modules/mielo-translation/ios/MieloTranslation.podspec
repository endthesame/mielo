Pod::Spec.new do |s|
  s.name           = 'MieloTranslation'
  s.version        = '1.0.0'
  s.summary        = 'On-device translation for Mielo'
  s.homepage       = 'https://github.com/endthesame/mielo'
  s.license        = { :type => 'MIT' }
  s.author         = 'Mielo'
  s.platform       = :ios, '17.6'
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'Translation'
  s.source_files   = '**/*.swift'
end
