// Host app for the Safari extension. Safari only loads web extensions that
// ship inside an app, so this just opens Safari's Extensions settings and quits.
#import <SafariServices/SafariServices.h>

int main(void) {
    [SFSafariApplication showPreferencesForExtensionWithIdentifier:@"com.nulljosh.youtube-punisher.extension"
                                                 completionHandler:^(NSError *error) {
        if (error) {
            fprintf(stderr, "%s\n", error.localizedDescription.UTF8String);
            exit(1);
        }
        exit(0);
    }];
    dispatch_main();
}
