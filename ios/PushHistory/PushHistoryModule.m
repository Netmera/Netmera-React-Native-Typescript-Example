//
//  PushHistoryModule.m
//  NetmeraTSExample
//
//  Copyright © 2026 Netmera Research. All rights reserved.
//

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(PushHistory, RCTEventEmitter)

RCT_EXTERN_METHOD(entries:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(recordSdkPush:(NSString *)payloadJSON
                  source:(NSString *)source
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(remove:(NSString *)id)
RCT_EXTERN_METHOD(clear)

@end
