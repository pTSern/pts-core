export {}

declare module "cc" {
    export interface Tween<T extends object = any> {
        wait(): Promise<boolean>
    }
}
