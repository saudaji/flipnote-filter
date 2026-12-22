// Cómo ve AVFoundation (QuickTime, Final Cut, la vista rápida del Finder) un cuadro de un video, en sRGB.
//   swift tools/video173/quicktime.swift archivo.mp4 segundo salida.png
import AVFoundation
import AppKit
let a = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let g = AVAssetImageGenerator(asset: asset)
g.appliesPreferredTrackTransform = true
g.requestedTimeToleranceBefore = .zero; g.requestedTimeToleranceAfter = .zero
let im = try g.copyCGImage(at: CMTime(seconds: Double(a[2])!, preferredTimescale: 90000), actualTime: nil)
let ctx = CGContext(data: nil, width: im.width, height: im.height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
ctx.draw(im, in: CGRect(x: 0, y: 0, width: im.width, height: im.height))
try NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[3]))
