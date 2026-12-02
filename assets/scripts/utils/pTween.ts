/// <reference path="../pTS.cc.d.ts" />
import { Tween, TweenSystem } from "cc";

const _$PATCHED = Symbol.for("pTS.tween.patched");
const _$AM_PATCHED = Symbol.for("pTS.tween.am_patched");
const _$STOP_WRAPPED = Symbol.for("pTS.tween.stop_wrapped");
const _$ON_SETTLE = Symbol.for("pTS.tween.on_settle");

type _TSettleFn = (completed: boolean) => void;

function _$fire_cancel(action: any): void {
    const fn: _TSettleFn | undefined = action?.[_$ON_SETTLE];
    if (fn) {
        action[_$ON_SETTLE] = undefined;
        fn(false);
    }
}

function _$ensure_am_patched(): void {
    const am: any = TweenSystem.instance?.ActionManager;
    if (!am || am[_$AM_PATCHED]) return;
    am[_$AM_PATCHED] = true;

    const _orig_remove = am.removeAction;
    am.removeAction = function (action: any) {
        _$fire_cancel(action);
        return _orig_remove.call(this, action);
    };

    const _orig_remove_all = am.removeAllActions;
    am.removeAllActions = function () {
        const targets = this._arrayTargets;
        if (targets) {
            for (let i = 0; i < targets.length; i++) {
                const actions = targets[i]?.actions;
                if (actions) {
                    for (let j = 0; j < actions.length; j++) {
                        _$fire_cancel(actions[j]);
                    }
                }
            }
        }
        return _orig_remove_all.call(this);
    };

    const _orig_remove_target = am._removeAllActionsFromTarget;
    am._removeAllActionsFromTarget = function (target: any, offNodeEvent: boolean) {
        const element = target != null ? this._hashTargets?.get(target) : null;
        if (element?.actions) {
            const snapshot = element.actions.slice();
            for (let i = 0; i < snapshot.length; i++) {
                _$fire_cancel(snapshot[i]);
            }
        }
        return _orig_remove_target.call(this, target, offNodeEvent);
    };

    const _orig_remove_idx = am._removeActionAtIndex;
    am._removeActionAtIndex = function (index: number, element: any) {
        const action = element?.actions?.[index];
        if (action) _$fire_cancel(action);
        return _orig_remove_idx.call(this, index, element);
    };
}

if (!(Tween.prototype as any)[_$PATCHED]) {
    (Tween.prototype as any)[_$PATCHED] = true;

    const _orig_start = Tween.prototype.start;

    Tween.prototype.wait = function (): Promise<boolean> {
        return (this as any)._$promise ?? Promise.resolve(false);
    };

    Tween.prototype.start = function (time: number = 0) {
        const self = this as any;

        // 1. Settle any still-running promise before restarting
        if (self._$resolve) {
            const prev_resolve = self._$resolve;
            self._$resolve = null;
            prev_resolve(false);
        }

        const run_id: number = (self._$run_id = (self._$run_id ?? 0) + 1);

        // 2. Delegate directly to Cocos's original start() — zero _actions mutation
        _orig_start.call(this, time);
        _$ensure_am_patched();

        const final: any = self._finalAction;
        if (!final) {
            self._$promise = Promise.resolve(false);
            return this;
        }

        // 3. Create deferred for this run
        let resolve_fn!: (completed: boolean) => void;
        self._$promise = new Promise<boolean>((rs) => {
            resolve_fn = rs;
        });
        self._$resolve = resolve_fn;

        const settle: _TSettleFn = (completed: boolean) => {
            if (self._$run_id !== run_id) return;
            if (!self._$resolve) return;
            const rs = self._$resolve;
            self._$resolve = null;
            rs(completed);
        };

        // 4. Attach handler via symbol slot (no wrapper stacking on reused RepeatForever)
        final[_$ON_SETTLE] = settle;

        if (!final[_$STOP_WRAPPED]) {
            final[_$STOP_WRAPPED] = true;
            const _orig_stop = final.stop;
            final.stop = function () {
                const done = typeof this.isDone === "function" ? this.isDone() : false;
                const fn: _TSettleFn | undefined = this[_$ON_SETTLE];
                this[_$ON_SETTLE] = undefined;
                const ret = _orig_stop.call(this);
                if (fn) fn(done);
                return ret;
            };
        }

        return this;
    };
}
