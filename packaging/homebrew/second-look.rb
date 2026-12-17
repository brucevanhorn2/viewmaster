cask "second-look" do
  version "{{VERSION}}"
  sha256 "{{SHA256}}"

  url "https://github.com/brucevanhorn2/second-look/releases/download/v#{version}/second-look-#{version}-universal.dmg"
  name "Second Look"
  desc "Read-only viewer for markdown, images, PDFs and branch diffs"
  homepage "https://github.com/brucevanhorn2/second-look"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: ">= :monterey"

  app "Second Look.app"

  zap trash: [
    "~/Library/Application Support/Second Look",
    "~/Library/Application Support/View Master",
    "~/Library/Logs/Second Look",
    "~/Library/Preferences/com.vanhorn.secondlook.plist",
    "~/Library/Saved Application State/com.vanhorn.secondlook.savedState",
  ]
end
