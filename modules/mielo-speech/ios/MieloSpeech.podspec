Pod::Spec.new do |s|
  s.name           = 'MieloSpeech'
  s.version        = '1.0.0'
  s.summary        = 'Offline Apple Speech recognition for Mielo'
  s.homepage       = 'https://github.com/endthesame/mielo'
  s.license        = { :type => 'MIT' }
  s.author         = 'Mielo'
  s.platform       = :ios, '16.4'
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'Speech'
  s.source_files   = '**/*.swift'
end
